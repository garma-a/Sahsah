import { MEMBERS_PER_ROOM } from "../platform/capacity.js";
import { DatabaseService } from "../../database/database.module.js";
import { GameplayTransactions } from "../platform/transaction.js";
import { GameplayOutbox } from "../platform/outbox.js";
import { RoomReceipts } from "../platform/receipts.js";
import { RoomAccess } from "./access.js";
import { GameplayIdentity } from "../platform/identity.js";
import { GameplayRuntime } from "../platform/runtime.js";
import { resolveSelections } from "./selections.js";
import { enrichContext, scoped } from "../platform/logging.js";
import { single, invariant, versionIncrement } from "../platform/invariant.js";
import { Injectable } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { randomInt, randomUUID } from "node:crypto";
import * as s from "../../database/schema/index.js";
import type { Contract } from "../contract.js";
import { digest, equalProof, proof } from "../platform/proof.js";
import { requireState } from "../platform/problem.js";
import { revision } from "../contract.js";
import { CatalogService } from "../catalog/catalog.js";
import { freshTime, iso, plusDay } from "../platform/clock.js";
import { activePlayers, bumpRoster, recordExposure } from "../games/roster.js";
import type { Actor, Game, Room, Tx, Member } from "../platform/types.js";

@Injectable()
export class RoomOperations {
  constructor(
    readonly runtime: GameplayRuntime,
    readonly identity: GameplayIdentity,
    readonly access: RoomAccess,
    readonly receipts: RoomReceipts,
    readonly outbox: GameplayOutbox,
    readonly transactions: GameplayTransactions,
    readonly database: DatabaseService,
    private catalog: CatalogService,
  ) {}
  @scoped("rooms.bump")
  async bump(
    db: Tx,
    room: Room,
    now: Date,
    semantic: boolean,
    changes: Partial<typeof s.rooms.$inferInsert> = {},
    activity = true,
  ) {
    const updated = single(
      await db
        .update(s.rooms)
        .set({
          stateVersion: room.stateVersion + 1n,
          lobbyGeneration: room.lobbyGeneration + Number(semantic),
          ...(activity
            ? {
                lastLobbyActivityAt: now.toISOString(),
                lobbyIdleExpiresAt: plusDay(now),
              }
            : {}),
          ...changes,
        })
        .where(eq(s.rooms.id, room.id))
        .returning(),
      "ROOMS_UPDATED_ROW",
    );
    versionIncrement(room.stateVersion, updated.stateVersion);
    invariant(
      updated.lobbyGeneration === room.lobbyGeneration + Number(semantic),
      "ROOM_READY_GENERATION_INCREMENT",
    );
    await this.outbox.hint(db, room.id, updated.stateVersion);
    return updated;
  }
  fields(room: Room, member?: Member): Partial<Contract<"Receipt">> {
    return {
      roomVersion: String(room.stateVersion),
      readyGeneration: room.lobbyGeneration,
      ...(member
        ? {
            membershipId: member.id,
            membershipVersion: String(member.stateVersion),
          }
        : {}),
    };
  }
  async lobby(db: Tx, room: Room, now: Date) {
    requireState(!room.closedAt, "ROOM_CLOSED", 410);
    const game = room.currentGameId
      ? (
          await db
            .select()
            .from(s.games)
            .where(eq(s.games.id, room.currentGameId))
        )[0]
      : undefined;
    requireState(!game || game.status !== "active", "GAME_ALREADY_STARTED");
    const base = Math.max(
      new Date(room.lastLobbyActivityAt).getTime(),
      game?.endedAt ? new Date(game.endedAt).getTime() : 0,
    );
    requireState(now.getTime() < base + 86400000, "ROOM_EXPIRED", 410);
    return game;
  }
  async invitation(
    actor: Actor,
    roomId: string,
  ): Promise<Contract<"Invitation">> {
    const room = await this.access.room(this.database.db, roomId, false);
    this.identity.host(room, actor);
    requireState(
      !room.closedAt && room.invitationCode && !room.invitationRevokedAt,
      "INVITATION_UNAVAILABLE",
      410,
    );
    requireState(
      Date.now() < new Date(room.invitationExpiresAt!).getTime(),
      "INVITATION_EXPIRED",
      410,
    );
    const base =
      process.env.GAMEPLAY_JOIN_BASE_URL ?? "http://localhost:3000/join/";
    return {
      code: room.invitationCode,
      joinUrl: `${base.replace(/\/$/, "")}/${room.invitationCode}`,
      issuedAt: iso(room.invitationIssuedAt!),
      expiresAt: iso(room.invitationExpiresAt!),
    };
  }
  async preview(code: string): Promise<Contract<"InvitationPreview">> {
    this.runtime.enabled();
    requireState(/^\d{6}$/.test(code), "INVALID_INVITATION", 400);
    return this.database.transaction(async (db) => {
      const room = (
        await db.select().from(s.rooms).where(eq(s.rooms.invitationCode, code))
      )[0];
      const now = await freshTime(db);
      requireState(
        room &&
          !room.closedAt &&
          !room.invitationRevokedAt &&
          now.getTime() < new Date(room.invitationExpiresAt!).getTime(),
        "INVITATION_UNAVAILABLE",
        404,
      );
      const members = await this.access.members(db, room.id);
      const game = room.currentGameId
        ? (await db.select().from(s.games).where(eq(s.games.id, room.currentGameId)))[0]
        : undefined;
      const runningGame = activeRoomGame(room, game, now);
      const availableSeats = seatsAvailable(room, members);
      const { admission } = this.runtime.admission.availability();
      const players = runningGame ? await activePlayers(db, runningGame.id) : [];
      const teamOne = players.filter((player) => player.teamNumber === 1).length;
      const teamTwo = players.filter((player) => player.teamNumber === 2).length;
      return {
        joinable:
          (runningGame || (room.presentationMode === "lobby" && game?.status !== "active")) &&
          availableSeats > 0 &&
          admission === "open",
        gameInProgress: runningGame !== undefined,
        ...(room.presentationMode !== "lobby" && !runningGame ? { awaitingLobby: true } : {}),
        ...(teamOne !== teamTwo ? { suggestedTeamNumber: teamOne < teamTwo ? 1 : 2 } : {}),
        teamOneName: room.teamOneName,
        teamTwoName: room.teamTwoName,
        availableSeats,
        expiresAt: iso(room.invitationExpiresAt!),
        admission,
      };
    }, { consistentRead: true });
  }
  @scoped("rooms.join")
  async join(
    code: string,
    actor: Actor | undefined,
    operationId: string,
    body: Contract<"JoinRoom">,
  ): Promise<Contract<"Receipt">> {
    this.runtime.enabled();
    requireState(/^\d{6}$/.test(code), "INVALID_INVITATION", 400);
    const hash = digest("joinRoom", code, {
      ...body,
      account:
        body.identity === "account" ? actor?.account?.accountId : undefined,
    });
    const old = (
      await this.database.db
        .select()
        .from(s.roomMemberships)
        .where(eq(s.roomMemberships.joinRequestId, operationId))
    )[0];
    const authorizeSource = (member: Member) => {
      if (body.identity === "account")
        requireState(
          actor?.account?.accountId === member.accountId,
          "FORBIDDEN",
          403,
        );
      else
        requireState(
          equalProof(
            member.reconnectCredentialHash,
            proof(
              "guest",
              member.id,
              body.identity === "anonymous" ? body.reconnectSecret : undefined,
            ),
          ),
          "INVALID_PROOF",
          401,
        );
      requireState(
        equalProof(member.joinRequestDigest, hash),
        "OPERATION_CONFLICT",
      );
    };
    if (old) {
      authorizeSource(old);
      const room = await this.access.room(this.database.db, old.roomId, false);
      const prior = await this.receipts.receipt(
        this.database.db,
        operationId,
        hash,
      );
      return {
        ...(prior ?? {
          operationId,
          roomId: old.roomId,
          acceptedAt: iso(old.joinedAt),
          effect: "changed",
          ...this.fields(room, old),
        }),
        accessState: room.closedAt
          ? "closed"
          : old.leftAt || old.removedAt || old.reconnectRevokedAt
            ? "revoked"
            : "live",
      };
    }
    if (body.identity === "account")
      requireState(actor?.account, "UNAUTHENTICATED", 401);
    return this.runtime.admission.allocate(`join:${operationId}`, hash, () =>
      this.transactions.transaction(async (db) => {
        const room = (
          await db
            .select()
            .from(s.rooms)
            .where(eq(s.rooms.invitationCode, code))
            .for("update")
        )[0];
        requireState(
          room && !room.closedAt && !room.invitationRevokedAt,
          "INVITATION_UNAVAILABLE",
          404,
        );
        enrichContext({ roomId: room.id });
        // Lifecycle mutations take the room lock first, then game, then accounts.
        const game = room.presentationMode === "game" && room.currentGameId
          ? (
              await db.select().from(s.games)
                .where(eq(s.games.id, room.currentGameId)).for("update")
            )[0]
          : undefined;
        if (game) enrichContext({ gameId: game.id });
        const account = actor ? await this.identity.activeAccount(db, actor) : undefined;
        const now = await freshTime(db);
        requireState(
          now.getTime() < new Date(room.invitationExpiresAt!).getTime(),
          "INVITATION_UNAVAILABLE",
          404,
        );
        const runningGame = activeRoomGame(room, game, now);
        if (!runningGame) {
          if (game?.status !== "active") await this.lobby(db, room, now);
          requireState(room.presentationMode === "lobby", "LOBBY_NOT_OPEN");
        }
        const members = await this.access.members(db, room.id);
        requireState(seatsAvailable(room, members) > 0, "ROOM_FULL");
        if (actor?.account)
          requireState(
            !members.some(
              (item) => item.accountId === actor.account!.accountId,
            ),
            "ALREADY_JOINED",
          );
        if (runningGame)
          requireState(!account?.activeGameId, "ACCOUNT_ALREADY_PLAYING");
        const memberId = randomUUID();
        const displayName = body.displayName.trim();
        const teamNumber = body.teamNumber;
        if (runningGame) {
          const players = await activePlayers(db, runningGame.id);
          const seatNumber = Array.from({ length: MEMBERS_PER_ROOM }, (_, i) => i + 1)
            .find((seat) => !players.some((player) => player.seatNumber === seat));
          requireState(seatNumber !== undefined, "ROOM_FULL");
          // An active-game membership requires its roster row. The existing deferred FK
          // checks the membership after both have been written in this transaction.
          await db.execute(sql`SET CONSTRAINTS game_players_room_membership DEFERRED`);
          await db.insert(s.gamePlayers).values({
            gameId: runningGame.id,
            roomId: room.id,
            roomMemberId: memberId,
            rosterSeatKey: memberId,
            seatNumber,
            accountId: account?.id,
            teamNumber,
            displayName: account?.displayName ?? displayName,
            joinedAt: now.toISOString(),
          });
        }
        const member = single(
          await db
            .insert(s.roomMemberships)
            .values({
              id: memberId,
              roomId: room.id,
              accountId: account?.id,
              displayName,
              lobbyTeamNumber: teamNumber,
              joinedAt: now.toISOString(),
              joinRequestId: operationId,
              joinRequestDigest: hash,
              ...(body.identity === "anonymous"
                ? {
                    reconnectCredentialHash: proof(
                      "guest",
                      memberId,
                      body.identity === "anonymous"
                        ? body.reconnectSecret
                        : undefined,
                    ),
                    reconnectIssuedAt: now.toISOString(),
                  }
                : {}),
            })
            .returning(),
          "ROOMS_MEMBER_ROW",
        );
        if (runningGame) {
          if (account) {
            await db.update(s.accounts)
              .set({ activeGameId: runningGame.id, activeGameClaimedAt: now.toISOString() })
              .where(eq(s.accounts.id, account.id));
            if (runningGame.activeBoardPosition !== null && runningGame.activeQuestionPosition !== null) {
              const question = single(
                await db.select({ id: s.gameQuestions.sourceQuestionId }).from(s.gameQuestions)
                  .where(and(
                    eq(s.gameQuestions.gameId, runningGame.id),
                    eq(s.gameQuestions.boardPosition, runningGame.activeBoardPosition),
                    eq(s.gameQuestions.questionPosition, runningGame.activeQuestionPosition),
                  )),
                "GAMES_ACTIVE_QUESTION_ROW",
              );
              await recordExposure(db, runningGame.id, question.id, [account.id], now);
            }
          }
          await bumpRoster(db, this.outbox, runningGame);
        }
        await this.resolveSelections(db, room, now);
        const updated = await this.bump(db, room, now, true, {}, !runningGame);
        return this.receipts.saveReceipt(
          db,
          updated,
          { ...actor, member },
          operationId,
          "joinRoom",
          hash,
          now,
          { ...this.fields(updated, member), accessState: "live" },
        );
      }),
    );
  }
  @scoped("rooms.rotate")
  async rotate(
    actor: Actor,
    roomId: string,
    operationId: string,
    body: Contract<"RoomMutation">,
  ): Promise<Contract<"Receipt">> {
    const hash = digest("rotateInvitation", roomId, body);
    return this.transactions.transaction(async (db) => {
      const room = await this.access.room(db, roomId);
      this.identity.host(room, actor);
      const prior = await this.receipts.receipt(db, operationId, hash);
      if (prior) return prior;
      const now = await freshTime(db);
      requireState(!room.closedAt, "ROOM_CLOSED", 410);
      const game = room.currentGameId
        ? (
            await db
              .select()
              .from(s.games)
              .where(eq(s.games.id, room.currentGameId))
          )[0]
        : undefined;
      if (game?.status !== "active") await this.lobby(db, room, now);
      requireState(
        revision(body.expectedRoomVersion) === room.stateVersion,
        "STALE_ROOM_VERSION",
        409,
        { currentRoomVersion: String(room.stateVersion) },
      );
      const updated = await this.bump(
        db,
        room,
        now,
        false,
        {
          invitationCode: String(randomInt(1000000)).padStart(6, "0"),
          invitationIssuedAt: now.toISOString(),
          invitationExpiresAt: plusDay(now),
          invitationRevokedAt: null,
        },
        true,
      );
      return this.receipts.saveReceipt(
        db,
        updated,
        actor,
        operationId,
        "rotateInvitation",
        hash,
        now,
        this.fields(updated),
      );
    });
  }
  @scoped("rooms.memberChange")
  async memberChange(
    actor: Actor,
    roomId: string,
    operationId: string,
    body: Pick<
      Contract<"Ready">,
      "expectedMembershipVersion" | "expectedReadyGeneration"
    > &
      Partial<Contract<"Ready"> & Contract<"MemberPatch">>,
    ready: boolean,
  ): Promise<Contract<"Receipt">> {
    const operation = ready ? "setReadiness" : "updateOwnMembership",
      hash = digest(operation, roomId, {
        ...body,
        actor: actor.member?.id ?? actor.account?.accountId,
      });
    return this.transactions.transaction(async (db) => {
      const room = await this.access.room(db, roomId),
        member = await this.access.membership(db, room, actor);
      const prior = await this.receipts.receipt(db, operationId, hash);
      if (prior) return prior;
      const now = await freshTime(db);
      await this.lobby(db, room, now);
      requireState(room.presentationMode === "lobby", "LOBBY_NOT_OPEN");
      requireState(
        member.accountId !== room.ownerAccountId,
        "HOST_SETUP_REQUIRED",
        403,
      );
      requireState(
        revision(body.expectedMembershipVersion) === member.stateVersion,
        "STALE_MEMBER_VERSION",
        409,
        { currentMembershipVersion: String(member.stateVersion) },
      );
      requireState(
        body.expectedReadyGeneration === room.lobbyGeneration,
        "STALE_READY_GENERATION",
        409,
        { currentReadyGeneration: room.lobbyGeneration },
      );
      const changes: Partial<typeof s.roomMemberships.$inferInsert> = {};
      let semantic = false;
      if (ready) {
        if (
          Boolean(body.ready) !==
          (member.readyForGeneration === room.lobbyGeneration)
        ) {
          changes.readyForGeneration = body.ready ? room.lobbyGeneration : null;
          changes.readyAt = body.ready ? now.toISOString() : null;
        }
      } else {
        requireState(
          body.displayName !== undefined || body.teamNumber !== undefined,
          "INVALID_INPUT",
          400,
        );
        if (
          body.displayName !== undefined &&
          String(body.displayName).trim() !== member.displayName
        )
          changes.displayName = String(body.displayName).trim();
        if (
          body.teamNumber !== undefined &&
          body.teamNumber !== member.lobbyTeamNumber
        ) {
          changes.lobbyTeamNumber = Number(body.teamNumber);
          semantic = true;
        }
      }
      if (!Object.keys(changes).length)
        return this.receipts.saveReceipt(
          db,
          room,
          { ...actor, member },
          operationId,
          operation,
          hash,
          now,
          { ...this.fields(room, member), effect: "none" },
        );
      const updatedMember = single(
        await db
          .update(s.roomMemberships)
          .set({ ...changes, stateVersion: member.stateVersion + 1n })
          .where(eq(s.roomMemberships.id, member.id))
          .returning(),
        "ROOMS_UPDATEDMEMBER_ROW",
      );
      versionIncrement(member.stateVersion, updatedMember.stateVersion);
      if (semantic) await this.resolveSelections(db, room, now);
      const updated = await this.bump(db, room, now, semantic);
      return this.receipts.saveReceipt(
        db,
        updated,
        { ...actor, member },
        operationId,
        operation,
        hash,
        now,
        this.fields(updated, updatedMember),
      );
    });
  }
  async resolveSelections(db: Tx, room: Room, now: Date, choices?: Contract<"Selection">[]) {
    return resolveSelections(db, this.catalog, room.id, await this.access.members(db, room.id), now, choices);
  }
  @scoped("rooms.saveSetup")
  async saveSetup(
    actor: Actor,
    roomId: string,
    operationId: string,
    body: Contract<"SaveSetup"> | Contract<"RoomMutation">,
  ): Promise<Contract<"Receipt">> {
    const setup = "selections" in body ? body : undefined;
    const operation = setup ? "saveRoomSetup" : "resolveRoomSetup";
    const hash = digest(operation, roomId, body);
    return this.transactions.transaction(async (db) => {
      const room = await this.access.room(db, roomId);
      this.identity.host(room, actor);
      const prior = await this.receipts.receipt(db, operationId, hash);
      if (prior) return prior;
      const now = await freshTime(db);
      await this.lobby(db, room, now);
      requireState(room.presentationMode === "lobby", "LOBBY_NOT_OPEN");
      requireState(
        revision(body.expectedRoomVersion) === room.stateVersion,
        "STALE_ROOM_VERSION",
        409,
        { currentRoomVersion: String(room.stateVersion) },
      );
      const teamNames = setup ? { teamOneName: setup.teamOneName, teamTwoName: setup.teamTwoName } : {};
      const namesChanged = setup &&
        (room.teamOneName !== setup.teamOneName || room.teamTwoName !== setup.teamTwoName);
      let teamChanged = false;
      if (setup) {
        const host = (await this.access.members(db, roomId)).find((member) => member.accountId === room.ownerAccountId);
        invariant(host, "ROOM_HOST_MEMBERSHIP");
        teamChanged = host.lobbyTeamNumber !== setup.hostTeamNumber;
        if (teamChanged) {
          await db.update(s.roomMemberships)
            .set({ lobbyTeamNumber: setup.hostTeamNumber, stateVersion: host.stateVersion + 1n })
            .where(eq(s.roomMemberships.id, host.id));
        }
      }
      const selectionChanged = await this.resolveSelections(db, room, now, setup?.selections);
      const semantic = teamChanged || selectionChanged;
      const changed = semantic || !!namesChanged;
      const updated = changed ? await this.bump(db, room, now, semantic, teamNames) : room;
      return this.receipts.saveReceipt(db, updated, actor, operationId, operation, hash, now, {
        ...this.fields(updated), effect: changed ? "changed" : "none",
      });
    });
  }
}


function activeRoomGame(room: Room, game: Game | undefined, now: Date): Game | undefined {
  if (room.presentationMode === "game" &&
      game?.status === "active" &&
      now.getTime() < new Date(game.idleExpiresAt).getTime()) return game;
}

function seatsAvailable(room: Room, members: Member[]) {
  const guests = members.filter((member) => member.accountId !== room.ownerAccountId).length;
  return Math.max(0, Math.min(MEMBERS_PER_ROOM - members.length, MEMBERS_PER_ROOM - 1 - guests));
}
