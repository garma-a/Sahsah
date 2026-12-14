import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { WebSocket } from "ws";
import { GameplayService } from "../dist/gameplay/platform/runtime.js";
import { gameplayFixture, secret } from "./gameplay/fixture.mjs";

const anonymous = (teamNumber = 1) => ({
  identity: "anonymous", displayName: "Guest", teamNumber, reconnectSecret: secret(),
});
const member = (teamNumber) => ({ identity: "account", displayName: "Submitted name", teamNumber });
const noAuth = { authorization: "" };

async function start(f) {
  const room = await f.create();
  const host = { control: room.control };
  const roomPath = `/rooms/${room.roomId}`;
  const invite = await f.call("GET", `${roomPath}/invitation`, undefined, host);
  assert.equal(invite.status, 200);
  const previewPath = `/room-invitations/${invite.body.code}`;
  const result = await f.call("POST", `${roomPath}/games`, {
    expectedRoomVersion: room.roomVersion,
    expectedReadyGeneration: room.readyGeneration,
  }, host);
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const gamePath = `/games/${result.body.gameId}`;
  return {
    room, roomPath, host, gameId: result.body.gameId, gamePath, previewPath,
    join: (body, headers = noAuth) => f.call("POST", `${previewPath}/memberships`, body, headers),
    snapshot: () => f.call("GET", roomPath, undefined, host),
    command: (name, expectedGameVersion, body = {}) =>
      f.call("POST", `${gamePath}/commands`, { name, expectedGameVersion, ...body }, host),
  };
}

test("late guests and accounts receive seats and live state, and accounts can rejoin", { timeout: 180000 }, async (t) => {
  const f = await gameplayFixture(t);
  const run = await start(f);
  const { call, owner } = f;
  const { room, roomPath, gamePath, gameId, join, previewPath, snapshot, command } = run;
  const signedIn = { account: 1 };
  const history = () => call("GET", "/accounts/me/history", undefined, signedIn);
  const preview = () => call("GET", previewPath, undefined, noAuth);
  const before = await preview();
  assert.equal(before.body.joinable, true);
  assert.equal(before.body.gameInProgress, true);
  assert.equal(before.body.availableSeats, 5);

  const socket = new WebSocket(f.base.replace("http", "ws") + "/realtime", { origin: "http://localhost:3000" });
  t.after(() => socket.terminate());
  const states = [];
  socket.on("message", (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.event === "state") states.push(message.data);
  });
  const waitForState = async (predicate) => {
    const deadline = Date.now() + 5000;
    while (!states.some(predicate)) {
      assert.ok(Date.now() < deadline, "timed out waiting for the host projection");
      await delay(10);
    }
  };
  await once(socket, "open");
  socket.send(JSON.stringify({
    event: "authenticate", data: {
      protocolVersion: 1, roomId: room.roomId, language: "ar",
      authorization: "Bearer a0", controllerSecret: room.control,
    },
  }));
  await waitForState(({ view }) => view.phase === "board");

  const guestBody = anonymous();
  const request = { authorization: "", operationId: randomUUID() };
  const guest = await join(guestBody, request);
  assert.equal(guest.status, 201, JSON.stringify(guest.body));
  const guestAuth = { authorization: `Bearer g.${guest.body.membershipId}.${guestBody.reconnectSecret}` };
  assert.equal((await call("GET", roomPath, undefined, guestAuth)).body.view.phase, "board");
  await waitForState(({ view }) =>
    view.phase === "board" && view.teams[0].players.some((p) => p.membershipId === guest.body.membershipId));
  assert.equal((await preview()).body.suggestedTeamNumber, 2);

  // Close one question before the account joins. Keep the next open so its
  // exposure starts at the join time.
  let projection = await snapshot();
  let version = projection.body.source.gameVersion;
  const apply = async (name, body) => {
    const result = await command(name, version, body);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    version = result.body.gameVersion;
  };
  const finishTile = async (questionPosition) => {
    const tile = { boardPosition: 1, questionPosition };
    await apply("reveal_answer", tile);
    await apply("resolve_question", { ...tile, winningTeamNumber: 2 });
  };
  await apply("open_question", { boardPosition: 1, questionPosition: 1 });
  await finishTile(1);
  await apply("open_question", { boardPosition: 1, questionPosition: 2 });

  const first = await join(member(2), signedIn);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.deepEqual((await join(guestBody, request)).body, guest.body);
  assert.equal((await join({ ...guestBody, teamNumber: 2 }, request)).body.code, "OPERATION_CONFLICT");
  assert.equal((await join(member(2), signedIn)).body.code, "ALREADY_JOINED");
  assert.equal((await call("GET", gamePath, undefined, signedIn)).body.view.phase, "question");
  assert.equal((await history()).body.items[0].gameId, gameId);
  projection = await snapshot();
  assert.deepEqual(projection.body.view.teams[1].players, [
    { membershipId: first.body.membershipId, displayName: "Player" },
  ]);

  const departure = await call("POST", `${roomPath}/memberships/me/departure`, {}, signedIn);
  assert.equal(departure.status, 200, JSON.stringify(departure.body));
  assert.deepEqual((await history()).body.items, []);
  const again = await join(member(1), signedIn);
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.notEqual(again.body.membershipId, first.body.membershipId);
  assert.equal((await call("GET", gamePath, undefined, signedIn)).status, 200);
  const { rows: seats } = await owner.query(
    "SELECT seat_number, room_member_id, left_at IS NULL AS live FROM game_players WHERE game_id=$1 AND account_id=$2 ORDER BY joined_at",
    [gameId, f.accounts[1]],
  );
  assert.deepEqual(seats, [
    { seat_number: 3, room_member_id: first.body.membershipId, live: false },
    { seat_number: 3, room_member_id: again.body.membershipId, live: true },
  ]);

  version = (await snapshot()).body.source.gameVersion;
  await finishTile(2);
  for (let questionPosition = 3; questionPosition <= 6; questionPosition++) {
    await apply("open_question", { boardPosition: 1, questionPosition });
    await finishTile(questionPosition);
  }
  const { rows: exposures } = await owner.query(
    `SELECT q.question_position, e.first_exposed_at
     FROM account_question_exposures e JOIN game_questions q
       ON q.game_id=e.first_game_id AND q.source_question_id=e.question_id
     WHERE e.account_id=$1 AND e.first_game_id=$2 ORDER BY q.question_position`,
    [f.accounts[1], gameId],
  );
  assert.deepEqual(exposures.map((q) => q.question_position), [2, 3, 4, 5, 6]);
  assert.equal(exposures[0].first_exposed_at.toISOString(), first.body.acceptedAt);

  await apply("end_game");
  const result = await call("GET", `${gamePath}/result`, undefined, signedIn);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const resultPlayers = result.body.teams.flatMap((team) => team.players);
  assert.ok(resultPlayers.some((player) => player.membershipId === again.body.membershipId));
  assert.ok(!resultPlayers.some((player) => player.membershipId === first.body.membershipId));
  const completed = (await history()).body;
  assert.equal(completed.gamesPlayed, 1);
  assert.equal(completed.items.length, 1);
  assert.equal(completed.items[0].teamNumber, 1);
  assert.equal(completed.packs[0].packsPlayed, 1);
  assert.equal((await owner.query("SELECT token_balance FROM accounts WHERE id=$1", [f.accounts[1]])).rows[0].token_balance, 3);
  assert.equal((await preview()).body.awaitingLobby, true);
  assert.equal((await join(anonymous())).body.code, "LOBBY_NOT_OPEN");
});

test("live join honors room capacity, invitation validity, bans and admission", { timeout: 180000 }, async (t) => {
  const f = await gameplayFixture(t);
  const { call, owner } = f;
  const { room, roomPath, gameId, previewPath, join, snapshot } = await start(f);
  const preview = () => call("GET", previewPath, undefined, noAuth);
  const rejected = async (code, body = anonymous(), headers = noAuth) => {
    assert.equal((await join(body, headers)).body.code, code);
  };
  const staff = (await owner.query("SELECT id FROM staff_accounts")).rows[0].id;
  const audit = randomUUID();
  await owner.query(
    `INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,reason)
     VALUES($1,$2,'account_ban','account',$3,$4,'Fixture')`,
    [audit, staff, f.accounts[1], randomUUID()],
  );
  await owner.query(
    "INSERT INTO account_bans(id,account_id,reason,banned_by,audit_event_id) VALUES($1,$2,'Fixture',$3,$4)",
    [randomUUID(), f.accounts[1], staff, audit],
  );
  await rejected("ACCOUNT_BANNED", member(1), { account: 1 });

  const invites = [];
  for (let i = 0; i < 5; i++) {
    const body = anonymous();
    const result = await join(body);
    assert.equal(result.status, 201, JSON.stringify(result.body));
    invites.push({ authorization: `Bearer g.${result.body.membershipId}.${body.reconnectSecret}` });
  }
  assert.equal((await preview()).body.joinable, false);
  assert.equal((await preview()).body.availableSeats, 0);
  await rejected("ROOM_FULL");
  assert.equal((await call("POST", `${roomPath}/memberships/me/departure`, {}, invites[0])).status, 200);
  assert.equal((await join(anonymous())).status, 201);
  assert.equal((await owner.query(
    "SELECT count(*)::int AS n FROM game_players WHERE game_id=$1 AND seat_number=2", [gameId],
  )).rows[0].n, 2);
  assert.equal((await call("POST", `${roomPath}/memberships/me/departure`, {}, invites[1])).status, 200);

  await owner.query("UPDATE rooms SET invitation_revoked_at=clock_timestamp() WHERE id=$1", [room.roomId]);
  await rejected("INVITATION_UNAVAILABLE");
  await owner.query(
    `UPDATE rooms SET invitation_revoked_at=NULL, invitation_issued_at=now()-interval '25 hours',
     invitation_expires_at=now()-interval '1 hour' WHERE id=$1`, [room.roomId],
  );
  await rejected("INVITATION_UNAVAILABLE");
  await owner.query(
    `UPDATE rooms SET invitation_issued_at=now(), invitation_expires_at=now()+interval '24 hours' WHERE id=$1`,
    [room.roomId],
  );
  const state = await snapshot();
  assert.equal((await call("POST", `${roomPath}/closure`, {
    expectedRoomVersion: state.body.source.roomVersion,
  }, { control: room.control })).status, 200);
  await rejected("INVITATION_UNAVAILABLE");

  const open = await start(f);
  f.setPressure(0.9);
  const { admission } = f.app.get(GameplayService);
  for (let i = 0; i < 3; i++)
    admission.update({ api: 0.9, database: 0.1, sampledAt: Date.now() });
  assert.equal((await call("GET", open.previewPath, undefined, noAuth)).body.admission, "paused");
  assert.equal((await open.join(anonymous())).body.code, "SERVER_AT_CAPACITY");
});

test("a concurrent end either beats a join or must retry at the new roster version", { timeout: 180000 }, async (t) => {
  const f = await gameplayFixture(t);
  const { room, gameId, join, command, snapshot } = await start(f);
  const [joined, ended] = await Promise.all([join(member(2), { account: 1 }), command("end_game", "0")]);
  if (joined.status === 201) {
    assert.equal(ended.body.code, "STALE_GAME_VERSION");
    assert.equal((await command("end_game", (await snapshot()).body.source.gameVersion)).status, 200);
  } else {
    assert.equal(joined.body.code, "LOBBY_NOT_OPEN");
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
  }
  const { rows: [state] } = await f.owner.query(
    `SELECT g.status, a.active_game_id,
       (SELECT count(*)::int FROM game_players WHERE game_id=g.id AND account_id=a.id) AS seats,
       (SELECT count(*)::int FROM room_memberships WHERE room_id=$3 AND account_id=a.id) AS memberships
     FROM games g CROSS JOIN accounts a WHERE g.id=$1 AND a.id=$2`,
    [gameId, f.accounts[1], room.roomId],
  );
  const accepted = Number(joined.status === 201);
  assert.deepEqual(state, { status: "finished", active_game_id: null, seats: accepted, memberships: accepted });
});
