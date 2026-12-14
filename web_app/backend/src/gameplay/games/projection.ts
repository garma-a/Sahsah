import { DatabaseService } from "../../database/database.module.js";
import { RoomAccess } from "../rooms/access.js";
import { GameplayIdentity } from "../platform/identity.js";
import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import * as s from "../../database/schema/index.js";
import { freshTime, iso, plusDay } from "../platform/clock.js";
import type { Actor, Game, Room, Tx } from "../platform/types.js";
import { GameOperations } from "./operations.js";
import { language as validLanguage } from "../catalog/catalog.js";
import {
  answerView,
  cardUrl,
  hintStages,
  local,
  questionView,
  suggested,
  timer,
} from "./content.js";
import { requireState } from "../platform/problem.js";
import { output, type Contract } from "../contract.js";
import { invariant } from "../platform/invariant.js";

function teamNumber(value: number | null): 1 | 2 | null {
  invariant(value === null || value === 1 || value === 2, "MEMBER_TEAM_NUMBER");
  return value;
}

/** Seated players by team, in seat order; `current` leaves out players who left. */
async function teamPlayers(db: Tx, gameId: string, current: boolean) {
  const fields = {
    membershipId: s.gamePlayers.roomMemberId,
    displayName: s.gamePlayers.displayName,
    teamNumber: s.gamePlayers.teamNumber,
  };
  const game = eq(s.gamePlayers.gameId, gameId);
  // A final scoreboard keeps the last occupant of each seat. Departed members retain access.
  const rows = current
    ? await db.select(fields).from(s.gamePlayers)
        .where(and(game, isNull(s.gamePlayers.leftAt)))
        .orderBy(asc(s.gamePlayers.seatNumber))
    : await db.selectDistinctOn([s.gamePlayers.seatNumber], fields).from(s.gamePlayers)
        .where(game)
        .orderBy(
          asc(s.gamePlayers.seatNumber),
          desc(s.gamePlayers.joinedAt),
          desc(isNull(s.gamePlayers.leftAt)),
          desc(s.gamePlayers.roomMemberId),
        );
  return (number: 1 | 2) =>
    rows
      .filter((row) => teamNumber(row.teamNumber) === number)
      .map(({ membershipId, displayName }) => ({ membershipId, displayName }));
}

const winner = (a: bigint | number, b: bigint | number) =>
  a === b ? null : a > b ? 1 : 2;

@Injectable()
export class ProjectionService {
  constructor(
    readonly identity: GameplayIdentity,
    readonly access: RoomAccess,
    readonly database: DatabaseService,
    private games: GameOperations,
  ) {}
  async authorize(db: Tx, game: Game, actor: Actor, historical: boolean) {
    const predicate = actor.member
      ? eq(s.gamePlayers.roomMemberId, actor.member.id)
      : eq(s.gamePlayers.accountId, actor.account!.accountId);
    const player = (
      await db
        .select()
        .from(s.gamePlayers)
        .where(and(eq(s.gamePlayers.gameId, game.id), predicate))
        .orderBy(desc(isNull(s.gamePlayers.leftAt)))
    )[0];
    requireState(
      player && (!actor.member || player.accountId === null),
      "FORBIDDEN",
      403,
    );
    if (!historical) {
      const room = await this.access.room(db, game.roomId, false);
      await this.access.membership(db, room, actor);
      requireState(
        !player.leftAt && room.currentGameId === game.id,
        "PARTICIPATION_ENDED",
        403,
      );
      if (actor.account?.accountId === game.hostAccountId)
        this.games.host(game, actor);
    }
    return player;
  }
  async room(
    actor: Actor,
    roomId: string,
    requestedLanguage?: string,
  ): Promise<Contract<"Snapshot">> {
    const language = validLanguage(requestedLanguage);
    return this.database.transaction(
      async (db) => {
        const room = await this.access.room(db, roomId, false);
        await this.access.membership(db, room, actor);
        const audience =
          actor.account?.accountId === room.ownerAccountId ? "host" : "viewer";
        if (audience === "host") this.identity.host(room, actor);
        const now = await freshTime(db);
        if (room.currentGameId && room.presentationMode === "game")
          return this.snapshot(
            db,
            room,
            await this.games.game(db, room.currentGameId, false),
            actor,
            language,
            now,
          );
        const previous = room.currentGameId
          ? await this.games.game(db, room.currentGameId, false)
          : undefined;
        const base = Math.max(
          new Date(room.lastLobbyActivityAt).getTime(),
          previous?.endedAt ? new Date(previous.endedAt).getTime() : 0,
        );
        requireState(now.getTime() < base + 86400000, "ROOM_EXPIRED", 410);
        const members = await this.access.members(db, roomId);
        const accountIds = members.flatMap((member) => member.accountId ? [member.accountId] : []);
        const accounts = await db.select({ id: s.accounts.id, avatarKey: s.accounts.avatarKey })
          .from(s.accounts).where(inArray(s.accounts.id, accountIds));
        const avatars = new Map(accounts.map((account) => [account.id, account.avatarKey]));
        const selections = await db
          .select({ selection: s.roomPackSelections, nameAr: s.categories.nameAr, nameFranco: s.categories.nameFranco })
          .from(s.roomPackSelections)
          .innerJoin(s.categories, eq(s.categories.id, s.roomPackSelections.categoryId))
          .where(eq(s.roomPackSelections.roomId, roomId))
          .orderBy(s.roomPackSelections.boardPosition);
        return {
          source: { roomVersion: String(room.stateVersion) },
          serverTime: now.toISOString(),
          language,
          view: {
            phase: "lobby",
            audience,
            roomId,
            teamOneName: room.teamOneName,
            teamTwoName: room.teamTwoName,
            members: members.map((member) => ({
              id: member.id,
              displayName: member.displayName,
              ...(member.accountId ? { avatarKey: output("ProfileAvatar", avatars.get(member.accountId) ?? null) } : {}),
              teamNumber: teamNumber(member.lobbyTeamNumber),
              host: member.accountId === room.ownerAccountId,
              memberVersion: String(member.stateVersion),
              ready: member.readyForGeneration === room.lobbyGeneration,
            })),
            selections: selections.map(({ selection: item, nameAr, nameFranco }) => ({
              categoryName: local(nameAr, nameFranco, language),
              boardPosition: item.boardPosition,
              categoryId: item.categoryId,
              packId: item.packId,
              observedRevision: String(item.observedRevision),
              ...(item.substitution ? { substitution: item.substitution } : {}),
              ...(item.decision ? { decision: item.decision } : {}),
              ...(item.eligibilityBasis ? { eligibilityBasis: item.eligibilityBasis.toString("hex") } : {}),
              ...(item.repeatConsentBasis
                ? {
                    repeatConsentBasis: item.repeatConsentBasis.toString("hex"),
                  }
                : {}),
            })),
            readyGeneration: room.lobbyGeneration,
            idleExpiresAt: plusDay(new Date(base)),
            ...(room.currentGameId
              ? { previousGameId: room.currentGameId }
              : {}),
          },
        };
      },
      { consistentRead: true },
    );
  }
  async game(
    actor: Actor,
    gameId: string,
    requestedLanguage?: string,
    resultOnly = false,
  ): Promise<Contract<"Snapshot"> | Contract<"Result">> {
    const language = validLanguage(requestedLanguage),
      initial = await this.games.game(this.database.db, gameId, false);
    await this.authorize(
      this.database.db,
      initial,
      actor,
      initial.status !== "active",
    );
    if (
      initial.status === "active" &&
      Date.now() >= new Date(initial.idleExpiresAt).getTime()
    )
      await this.games.expire(gameId);
    return this.database.transaction(
      async (db) => {
        const game = await this.games.game(db, gameId, false),
          room = await this.access.room(db, game.roomId, false),
          now = await freshTime(db);
        await this.authorize(db, game, actor, game.status !== "active");
        if (resultOnly) {
          requireState(game.status !== "active", "RESULT_NOT_READY");
          return this.result(db, game, language);
        }
        return this.snapshot(db, room, game, actor, language, now);
      },
      { consistentRead: true },
    );
  }
  async result(
    db: Tx,
    game: Game,
    language: Contract<"Language">,
  ): Promise<Contract<"Result">> {
    invariant(game.status !== "active" && game.endReason, "RESULT_TERMINAL");
    const questions = await db
      .select()
      .from(s.gameQuestions)
      .where(eq(s.gameQuestions.gameId, game.id));
    const packs = await db
      .select()
      .from(s.gamePacks)
      .where(eq(s.gamePacks.gameId, game.id))
      .orderBy(s.gamePacks.boardPosition);
    const players = await teamPlayers(db, game.id, false);
    const awards = (number: number, rows = questions) =>
      rows
        .filter((q) => q.winningTeamNumber === number)
        .reduce((sum, q) => sum + (q.awardedPoints ?? 0), 0);
    return {
      gameId: game.id,
      roomId: game.roomId,
      status: game.status,
      endReason: game.endReason,
      endedAt: iso(game.endedAt!),
      resolvedQuestionCount: questions.filter((q) => q.resolvedAt).length,
      winningTeamNumber: winner(game.teamOneScore, game.teamTwoScore),
      teams: ([1, 2] as const).map((number) => {
        const score = number === 1 ? game.teamOneScore : game.teamTwoScore;
        return {
          number,
          name: number === 1 ? game.teamOneName : game.teamTwoName,
          score: String(score),
          players: players(number),
          questionAwardTotal: awards(number),
          manualAdjustmentTotal: String(score - BigInt(awards(number))),
        };
      }),
      categories: packs.map((pack) => {
        const qs = questions.filter(
            (q) => q.boardPosition === pack.boardPosition,
          ),
          a = awards(1, qs),
          b = awards(2, qs);
        return {
          boardPosition: pack.boardPosition,
          categoryId: pack.categoryId,
          name: local(pack.categoryNameAr, pack.categoryNameFranco, language),
          resolvedCount: qs.filter((q) => q.resolvedAt).length,
          teamOneAwardPoints: a,
          teamTwoAwardPoints: b,
          winningTeamNumber: winner(a, b),
        };
      }),
    };
  }
  async snapshot(
    db: Tx,
    room: Room,
    game: Game,
    actor: Actor,
    language: Contract<"Language">,
    now: Date,
  ): Promise<Contract<"Snapshot">> {
    await this.authorize(db, game, actor, game.status !== "active");
    const host = actor.account?.accountId === game.hostAccountId,
      audience: "host" | "viewer" = host ? "host" : "viewer";
    const base = {
      source: {
        roomVersion: String(room.stateVersion),
        gameId: game.id,
        gameVersion: String(game.stateVersion),
        gameProjectionVersion: String(game.projectionVersion),
      },
      serverTime: now.toISOString(),
      language,
    };
    if (game.status !== "active")
      return {
        ...base,
        view: {
          phase: "result",
          audience,
          result: await this.result(db, game, language),
        },
      };
    requireState(
      now.getTime() < new Date(game.idleExpiresAt).getTime(),
      "GAME_EXPIRED",
      410,
    );
    const players = await teamPlayers(db, game.id, true);
    const teams = ([1, 2] as const).map((number) => ({
      number,
      name: number === 1 ? game.teamOneName : game.teamTwoName,
      score: String(number === 1 ? game.teamOneScore : game.teamTwoScore),
      players: players(number),
    }));
    const common = {
      audience,
      roomId: room.id,
      gameId: game.id,
      teams,
      idleExpiresAt: iso(game.idleExpiresAt),
    };
    if (!game.activeBoardPosition) {
      const packs = await db
        .select()
        .from(s.gamePacks)
        .where(eq(s.gamePacks.gameId, game.id))
        .orderBy(s.gamePacks.boardPosition);
      const questions = await db
        .select()
        .from(s.gameQuestions)
        .where(eq(s.gameQuestions.gameId, game.id))
        .orderBy(
          s.gameQuestions.boardPosition,
          s.gameQuestions.questionPosition,
        );
      const boardSnapshot = {
        ...base,
        view: {
          phase: "board",
          ...common,
          board: packs.map((pack) => ({
            boardPosition: pack.boardPosition,
            categoryId: pack.categoryId,
            packId: pack.packId,
            name: local(pack.categoryNameAr, pack.categoryNameFranco, language),
            tiles: questions
              .filter((q) => q.boardPosition === pack.boardPosition)
              .map((q) => ({
                questionPosition: q.questionPosition,
                basePoints: q.basePoints,
                state: q.resolvedAt
                  ? "resolved"
                  : q.revealedAt
                    ? "revealed"
                    : q.firstOpenedAt
                      ? "opened"
                      : "unopened",
                ...(q.resolvedAt
                  ? {
                      winningTeamNumber: q.winningTeamNumber,
                      awardedPoints: q.awardedPoints,
                    }
                  : {}),
              })),
          })),
        },
      };
      // The database constrains tile points/teams; the serializer checks the phase union.
      return boardSnapshot as Contract<"Snapshot">;
    }
    const q = (
      await db
        .select()
        .from(s.gameQuestions)
        .where(
          this.games.slot({
            gameId: game.id,
            boardPosition: game.activeBoardPosition,
            questionPosition: game.activeQuestionPosition!,
          }),
        )
    )[0];
    requireState(q && q.contentSnapshot, "CONTENT_PURGED", 410);
    const media = await db
      .select({
        mediaRole: s.gameQuestionMedia.mediaRole,
        variantNumber: s.gameQuestionMedia.variantNumber,
        durationMs: s.mediaAssets.durationMs,
      })
      .from(s.gameQuestionMedia)
      .innerJoin(
        s.mediaAssets,
        eq(s.mediaAssets.id, s.gameQuestionMedia.mediaAssetId),
      )
      .where(
        and(
          eq(s.gameQuestionMedia.gameId, q.gameId),
          eq(s.gameQuestionMedia.boardPosition, q.boardPosition),
          eq(s.gameQuestionMedia.questionPosition, q.questionPosition),
        ),
      );
    const controls = ["return_to_board", "adjust_score", "end_game"];
    if (q.revealedAt) controls.push("resolve_question");
    else {
      if (q.stageIndex < hintStages(q) - 1)
        controls.push("advance_hint");
      if (q.format === "IMAGE_MEMORY")
        controls.push(q.memoryImageVisible ? "hide_memory" : "show_memory");
      if (q.format !== "IMAGE_MEMORY" || q.memoryFirstHiddenAt) {
        controls.push("reveal_answer", "reset_timer");
        if (q.timerState === "running") controls.push("pause_timer");
        if (q.timerState === "paused") controls.push("resume_timer");
      }
    }
    const snapshot = {
      ...base,
      view: {
        phase: q.revealedAt ? "answer" : "question",
        ...common,
        boardPosition: q.boardPosition,
        questionPosition: q.questionPosition,
        basePoints: q.basePoints,
        suggestedPoints: suggested(q),
        timer: timer(q, now),
        question: questionView(q, media, host, language, cardUrl(q)),
        ...(q.revealedAt
          ? { answer: answerView(q, media, host, language) }
          : {}),
        ...(host
          ? {
              controls,
              ...(q.revealedAt
                ? {
                    feedback: {
                      version: String(q.feedbackVersion),
                      ...(q.feedbackVote ? { vote: q.feedbackVote } : {}),
                    },
                  }
                : {}),
            }
          : {}),
      },
    };
    // Phase/format are assembled together; Standard Schema checks their correlated union.
    return snapshot as Contract<"Snapshot">;
  }
}
