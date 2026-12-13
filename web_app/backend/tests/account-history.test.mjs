import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { gameplayFixture, secret } from "./gameplay/fixture.mjs";

test("account history: own games only, totals, outcome, packs, paging and refusals", { timeout: 180000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 2, tokens: 2 });
  const { call } = f;
  const history = (query = "", options = {}) => call("GET", `/accounts/me/history${query}`, undefined, options);

  const empty = await history();
  assert.equal(empty.status, 200, JSON.stringify(empty.body));
  assert.deepEqual(empty.body, { gamesPlayed: 0, gamesWon: 0, packs: [], items: [] });

  // The host sits in team 1, as new rooms do.
  const control = secret();
  const room = await call("POST", "/rooms", { teamOneName: "الأسود", teamTwoName: "النمور", hostTeamNumber: 1, selections: f.selections, proposedControlSecret: control });
  assert.equal(room.status, 201, JSON.stringify(room.body));
  const headers = { control };
  const invitation = await call("GET", `/rooms/${room.body.roomId}/invitation`, undefined, headers);
  const guestSecret = secret();
  const joined = await call("POST", `/room-invitations/${invitation.body.code}/memberships`, { identity: "anonymous", displayName: "Guest", teamNumber: 2, reconnectSecret: guestSecret }, { authorization: "" });
  assert.equal(joined.status, 201, JSON.stringify(joined.body));
  const ready = await call("PUT", `/rooms/${room.body.roomId}/memberships/me/readiness`, { expectedMembershipVersion: "0", expectedReadyGeneration: joined.body.readyGeneration, ready: true }, { authorization: `Bearer g.${joined.body.membershipId}.${guestSecret}` });
  assert.equal(ready.status, 200, JSON.stringify(ready.body));
  const game = await call("POST", `/rooms/${room.body.roomId}/games`, { expectedRoomVersion: ready.body.roomVersion, expectedReadyGeneration: ready.body.readyGeneration }, headers);
  assert.equal(game.status, 201, JSON.stringify(game.body));
  const gameId = game.body.gameId;

  const unopened = await history();
  assert.deepEqual(unopened.body.items.map((g) => [g.gameId, g.status, g.teamNumber, g.outcome]), [[gameId, "active", 1, undefined]], "a running game is listed, not counted");
  assert.equal(unopened.body.gamesPlayed, 0);

  const tile = { boardPosition: 1, questionPosition: 1 };
  let r = await call("POST", `/games/${gameId}/commands`, { name: "open_question", expectedGameVersion: "0", ...tile }, headers);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call("POST", `/games/${gameId}/commands`, { name: "reveal_answer", expectedGameVersion: r.body.gameVersion, ...tile }, headers);
  r = await call("POST", `/games/${gameId}/commands`, { name: "resolve_question", expectedGameVersion: r.body.gameVersion, ...tile, winningTeamNumber: 1 }, headers);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call("POST", `/games/${gameId}/commands`, { name: "end_game", expectedGameVersion: r.body.gameVersion }, headers);
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const after = await history();
  assert.equal(after.status, 200, JSON.stringify(after.body));
  assert.equal(after.body.gamesPlayed, 1);
  assert.equal(after.body.gamesWon, 1);
  const [played] = after.body.items;
  assert.deepEqual([played.gameId, played.roomId, played.status, played.teamNumber, played.outcome], [gameId, room.body.roomId, "finished", 1, "won"]);
  assert.deepEqual(played.teams, [{ number: 1, name: "الأسود", score: "200" }, { number: 2, name: "النمور", score: "0" }]);
  assert.ok(played.startedAt && played.endedAt);
  assert.equal(after.body.nextCursor, undefined);

  // A completed pack counts once per category.
  await f.owner.query("INSERT INTO account_pack_completions(account_id, game_id, board_position) VALUES($1,$2,1),($1,$2,2)", [f.accounts[0], gameId]);
  const categories = (await f.owner.query("SELECT board_position, category_id FROM game_packs WHERE game_id=$1 AND board_position IN (1,2) ORDER BY board_position", [gameId])).rows;
  const packs = (await history()).body.packs;
  assert.deepEqual(packs.map((p) => p.packsPlayed), [1, 1]);
  assert.deepEqual(new Set(packs.map((p) => p.categoryId)), new Set(categories.map((c) => c.category_id)));

  // Another account sees none of it.
  assert.deepEqual((await history("", { account: 1 })).body, { gamesPlayed: 0, gamesWon: 0, packs: [], items: [] });
  // Signed out, and bad cursors, are refused.
  assert.equal((await history("", { authorization: "" })).status, 401);
  assert.equal((await history("?cursor=nope")).status, 400);
  const pastEnd = Buffer.from(JSON.stringify(["2000-01-01 00:00:00.123456+00", randomUUID()])).toString("base64url");
  assert.deepEqual((await history(`?cursor=${pastEnd}`)).body, { items: [] }, "later pages carry no totals");
  const isoCursor = Buffer.from(JSON.stringify(["2000-01-01T00:00:00Z", randomUUID()])).toString("base64url");
  assert.equal((await history(`?cursor=${isoCursor}`)).status, 400);
  const badId = Buffer.from(JSON.stringify(["2000-01-01 00:00:00+00", "nope"])).toString("base64url");
  assert.equal((await history(`?cursor=${badId}`)).body.code, "INVALID_CURSOR");

});
