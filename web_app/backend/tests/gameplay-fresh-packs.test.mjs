import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { gameplayFixture, secret } from "./gameplay/fixture.mjs";

test("lobby resolves fresh substitutes and fences repeat consent against the roster and catalog", async (t) => {
  const f = await gameplayFixture(t);
  const { call, owner, selections, accounts } = f;
  const [first, second, third] = selections;
  const substitute = randomUUID();
  const backup = randomUUID();
  for (const [pack, number] of [[substitute, 2], [backup, 3]]) {
    await owner.query(
      "INSERT INTO question_packs(id,category_id,pack_number,publication_state) VALUES($1,$2,$3,'published')",
      [pack, first.categoryId, number],
    );
    await owner.query(
      "INSERT INTO questions(id,pack_id,slot_number,format,prompt_ar,answer_ar) SELECT gen_random_uuid(),$1,n,'STANDARD','Prompt','Answer' FROM generate_series(1,6) n",
      [pack],
    );
  }
  await owner.query(
    "INSERT INTO account_question_exposures(account_id,question_id) SELECT $1,id FROM questions WHERE pack_id IN ($2,$3) AND slot_number=1",
    [accounts[1], first.packId, second.packId],
  );
  const room = await f.create();
  const path = `/rooms/${room.roomId}`;
  const host = { control: room.control };
  const lobby = async () => {
    const result = await call("GET", path, undefined, host);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  const invite = await call("GET", `${path}/invitation`, undefined, host);
  const joinPath = `/room-invitations/${invite.body.code}/memberships`;
  const joinBody = { identity: "account", displayName: "Player Two", teamNumber: 2 };
  const joinHeaders = { account: 1, operationId: randomUUID() };
  const join = await call("POST", joinPath, joinBody, joinHeaders);
  assert.equal(join.status, 201, JSON.stringify(join.body));
  assert.deepEqual((await call("POST", joinPath, joinBody, joinHeaders)).body, join.body);

  let snapshot = await lobby();
  assert.equal(snapshot.view.selections[0].packId, substitute);
  assert.equal(snapshot.view.selections[0].substitution, "fresh");
  const pending = snapshot.view.selections[1];
  assert.equal(pending.packId, second.packId);
  assert.equal(pending.decision, "repeat");
  assert.match(pending.eligibilityBasis, /^[a-f0-9]{64}$/);
  const ready = async () => {
    const current = await lobby();
    const member = current.view.members.find((member) => member.id === join.body.membershipId);
    return call("PUT", `${path}/memberships/me/readiness`, {
      expectedMembershipVersion: member.memberVersion,
      expectedReadyGeneration: current.view.readyGeneration,
      ready: true,
    }, { account: 1 });
  };
  const start = async () => {
    const current = await lobby();
    return call("POST", `${path}/games`, {
      expectedRoomVersion: current.source.roomVersion,
      expectedReadyGeneration: current.view.readyGeneration,
    }, { ...host, repeatConsent: true });
  };
  assert.equal((await ready()).status, 200);
  assert.equal((await start()).body.code, "REPEAT_CONSENT_REQUIRED");

  const setupBody = (current, teamNumber = null) => ({
    expectedRoomVersion: current.source.roomVersion,
    teamOneName: "A", teamTwoName: "B", hostTeamNumber: teamNumber,
    selections: current.view.selections.map(({ categoryId, boardPosition, packId, observedRevision }) =>
      ({ categoryId, boardPosition, packId, observedRevision })),
  });
  const accept = async () => {
    const current = await lobby();
    const body = setupBody(current, current.view.members.find((member) => member.host).teamNumber);
    body.selections[1].repeatConsentBasis = current.view.selections[1].eligibilityBasis;
    const headers = { ...host, operationId: randomUUID() };
    const saved = await call("PUT", `${path}/setup`, body, headers);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual((await call("PUT", `${path}/setup`, body, headers)).body, saved.body);
    return saved;
  };
  const accepted = await accept();
  snapshot = await lobby();
  assert.equal(snapshot.view.selections[1].decision, undefined);
  assert.equal(snapshot.view.selections[1].repeatConsentBasis, pending.eligibilityBasis);
  assert.equal(snapshot.view.members.find((member) => !member.host).ready, false);
  const cosmetic = await call("PUT", `${path}/setup`, { ...setupBody(snapshot), teamOneName: "Renamed" }, host);
  assert.equal(cosmetic.body.readyGeneration, accepted.body.readyGeneration);
  snapshot = await lobby();
  assert.equal(snapshot.view.selections[1].repeatConsentBasis, pending.eligibilityBasis);

  const teamSetup = setupBody(snapshot, 1);
  teamSetup.selections[1].repeatConsentBasis = pending.eligibilityBasis;
  const changedTeam = await call("PUT", `${path}/setup`, teamSetup, host);
  assert.equal(changedTeam.status, 200);
  snapshot = await lobby();
  assert.equal(snapshot.view.selections[1].decision, "repeat");
  assert.notEqual(snapshot.view.selections[1].eligibilityBasis, pending.eligibilityBasis);
  await accept();

  await owner.query("UPDATE question_packs SET archived_at=now() WHERE id=$1", [substitute]);
  await owner.query("UPDATE question_packs SET archived_at=now() WHERE id=$1", [third.packId]);
  await owner.query("UPDATE question_packs SET content_revision=content_revision+1 WHERE id=$1", [second.packId]);
  assert.equal((await ready()).status, 200);
  assert.equal((await start()).body.code, "SELECTION_CHANGED");
  snapshot = await lobby();
  const resolveBody = { expectedRoomVersion: snapshot.source.roomVersion };
  const resolveHeaders = { ...host, operationId: randomUUID() };
  const resolved = await call("POST", `${path}/setup/resolve`, resolveBody, resolveHeaders);
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  assert.deepEqual((await call("POST", `${path}/setup/resolve`, resolveBody, resolveHeaders)).body, resolved.body);
  snapshot = await lobby();
  assert.equal(snapshot.view.selections[0].packId, backup);
  assert.equal(snapshot.view.selections[0].substitution, "catalog");
  assert.equal(snapshot.view.selections[1].observedRevision, "2");
  assert.equal(snapshot.view.selections[1].decision, "repeat");
  assert.equal(snapshot.view.selections[2].decision, "unavailable");
  assert.equal(snapshot.view.selections[2].eligibilityBasis, undefined);
  const debits = await owner.query("SELECT count(*)::int AS n FROM token_ledger_entries WHERE entry_kind='game_debit'");
  assert.equal(debits.rows[0].n, 0);
});

test("a host can create a free lobby with explicit consent against their own catalog basis", async (t) => {
  const { call, owner, accounts, selections } = await gameplayFixture(t);
  const [first] = selections;
  await owner.query(
    "INSERT INTO account_question_exposures(account_id,question_id) SELECT $1,id FROM questions WHERE pack_id=$2 AND slot_number=1",
    [accounts[0], first.packId],
  );
  const page = await call("GET", `/categories/${first.categoryId}/packs?limit=1`);
  const pack = page.body.items[0];
  assert.equal(pack.repeatRequired, true);
  const control = secret();
  const body = { teamOneName: "A", teamTwoName: "B", hostTeamNumber: null, selections, proposedControlSecret: control };
  const refused = await call("POST", "/rooms", body, { repeatConsent: true });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, "REPEAT_CONSENT_REQUIRED");
  const headers = { operationId: randomUUID(), repeatConsent: true };
  const accepted = { ...body, selections: [{ ...first, repeatConsentBasis: pack.eligibilityBasis }, ...selections.slice(1)] };
  const created = await call("POST", "/rooms", accepted, headers);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual((await call("POST", "/rooms", accepted, headers)).body, created.body);
  const lobby = await call("GET", `/rooms/${created.body.roomId}`, undefined, { control });
  assert.equal(lobby.body.view.selections[0].decision, undefined);
  assert.notEqual(lobby.body.view.selections[0].repeatConsentBasis, pack.eligibilityBasis);
  const balance = await owner.query("SELECT token_balance FROM accounts WHERE id=$1", [accounts[0]]);
  assert.equal(balance.rows[0].token_balance, 3);
  const started = await call("POST", `/rooms/${created.body.roomId}/games`, {
    expectedRoomVersion: created.body.roomVersion,
    expectedReadyGeneration: created.body.readyGeneration,
  }, { control, repeatConsent: true });
  assert.equal(started.status, 201, JSON.stringify(started.body));
});


test("clients without repeat-consent support can create and start a repeat pack with a single debit", async (t) => {
  const f = await gameplayFixture(t);
  const { call, owner, accounts, selections } = f;
  const [first] = selections;
  await owner.query(
    "INSERT INTO account_question_exposures(account_id,question_id) SELECT $1,id FROM questions WHERE pack_id=$2 AND slot_number=1",
    [accounts[0], first.packId],
  );

  const room = await f.create();
  const recoveredRoom = await call("POST", "/rooms", room.body, { operationId: room.operationId });
  assert.equal(recoveredRoom.status, 201);
  assert.equal(recoveredRoom.body.roomId, room.roomId);
  const path = `/rooms/${room.roomId}/games`;
  const body = { expectedRoomVersion: room.roomVersion, expectedReadyGeneration: room.readyGeneration };
  const control = { control: room.control };
  const refused = await call("POST", path, body, { ...control, repeatConsent: true });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, "REPEAT_CONSENT_REQUIRED");

  const headers = { ...control, operationId: randomUUID() };
  const started = await call("POST", path, body, headers);
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const replay = await call("POST", path, body, headers);
  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, started.body);

  const debits = await owner.query(
    "SELECT game_id, amount FROM token_ledger_entries WHERE account_id=$1 AND entry_kind='game_debit'",
    [accounts[0]],
  );
  assert.deepEqual(debits.rows, [{ game_id: started.body.gameId, amount: -1 }]);
  const accepted = await owner.query(
    "SELECT pack_id, repeat_accepted_at, repeat_accepted_by_seat FROM game_packs WHERE game_id=$1 AND repeat_accepted_at IS NOT NULL",
    [started.body.gameId],
  );
  assert.deepEqual(accepted.rows, [{
    pack_id: first.packId, repeat_accepted_at: new Date(started.body.acceptedAt), repeat_accepted_by_seat: 1,
  }]);
});
