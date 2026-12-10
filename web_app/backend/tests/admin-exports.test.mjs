import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createAdminApplication } from "../dist/admin/app.js";
import { decodeUtf8, parseCsv } from "../dist/admin/content/csv.js";
import { downloadExport } from "../dist/admin/exports/download.js";
import { hashPassword } from "../dist/admin/passwords.js";
import { gameplayFixture } from "./gameplay/fixture.mjs";

const kinds = ["users", "games", "packs", "payments"];
const headers = {
  users: "account_id,display_name,state,created_at_utc,token_balance,games_hosted,first_game_at_utc,last_game_at_utc",
  games: "game_id,room_id,host_account_id,category_names_ar,started_at_utc,ended_at_utc,status,team_count,questions_played",
  packs: "category_name_ar,pack_id,pack_number,status,question_count,times_played,created_at_utc,last_published_at_utc",
  payments: "order_id,buyer_account_id,beneficiary_account_id,created_at_utc,token_quantity,base_major_units,discount_major_units,total_major_units,currency,promo_code,status,payment_kind",
};
const range = "?from=2025-07-09&to=2025-07-09";

async function startAdmin(t, f) {
  const roles = ["editor", "admin", "super_admin"];
  const password = "exports-fixture-password";
  const hash = await hashPassword(password);
  const staffIds = Object.fromEntries(roles.map((role) => [role, randomUUID()]));
  for (const role of roles) {
    await f.owner.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash) VALUES($1,$2,$3,$4)",
      [staffIds[role], role, `${role}@example.test`, hash]);
  }
  const admin = await createAdminApplication({
    NODE_ENV: "test",
    DATABASE_URL: f.pg.url("sahsah_app", "sahsah_gameplay_races"),
    ADMIN_SESSION_SECRET: "exports-test-session-secret-with-at-least-32-characters",
  });
  const server = admin.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await admin.close();
  });
  const root = `http://127.0.0.1:${server.address().port}/admin`;
  const sessions = {};
  for (const role of roles) {
    const email = `${role}@example.test`;
    const response = await fetch(`${root}/login`, { method: "POST", body: new URLSearchParams({ email, password }), redirect: "manual" });
    assert.equal(response.status, 302);
    sessions[role] = response.headers.get("set-cookie").split(";")[0];
  }
  const origin = new URL(root).origin;
  const request = (path, role = "admin", method = "GET", headers = {}) =>
    fetch(`${root}${path}`, { headers: { ...(sessions[role] && { Cookie: sessions[role] }), ...headers }, redirect: "manual", method });
  const exportRequest = (path, role, headers = { Origin: origin, "Sec-Fetch-Site": "same-origin" }) =>
    request(`/api/exports/${path}`, role, "POST", headers);
  const download = async (kind, query = "", role, intentHeaders) => {
    const response = await exportRequest(kind + query, role, intentHeaders);
    if (response.status !== 200) assert.fail(`Export returned ${response.status}: ${await response.text()}`);
    assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(response.headers.get("cache-control"), "no-store");
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const raw = decodeUtf8(bytes);
    const [columns, ...data] = parseCsv(raw);
    assert.equal(columns.join(","), headers[kind]);
    assert.equal(response.headers.get("x-export-row-count"), String(data.length));
    assert.match(raw, /\r\n$/);
    assert.doesNotMatch(raw, /@example\.test|\+2012300\d{5}/);
    const rows = data.map((row) => {
      assert.equal(row.length, columns.length);
      return Object.fromEntries(columns.map((column, index) => [column, row[index]]));
    });
    return { rows, raw, response };
  };
  return { request, exportRequest, download, staffIds, origin, database: admin.database };
}

test("Admin CSV exports enforce roles and report existing data, filters and audit counts", { timeout: 240_000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 5, tokens: 3 });
  const { owner, selections } = f;
  const { request, exportRequest, download, staffIds, origin } = await startAdmin(t, f);
  const audit = async () => (await owner.query(
    "SELECT action_code, staff_account_id, details FROM staff_audit_events WHERE target_kind='export' ORDER BY created_at, id",
  )).rows;
  for (const kind of kinds) {
    const forbidden = await exportRequest(kind, "editor");
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { error: "forbidden" });
  }
  assert.equal((await request("/api/pages/exports", "editor")).status, 403);
  assert.equal((await request("/pages/exports", "editor")).headers.get("location"), "/admin");
  const anonymous = await exportRequest("users", "anonymous");
  assert.equal(anonymous.status, 403);
  assert.deepEqual(await anonymous.json(), { error: "forbidden" });
  for (const method of ["GET", "HEAD"]) {
    const response = await request("/api/exports/users", "admin", method);
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "POST");
  }
  for (const headers of [
    {},
    { Origin: "null" },
    { Origin: "https://elsewhere.example" },
    { Origin: origin, "Sec-Fetch-Site": "same-site" },
    { Origin: origin, "Sec-Fetch-Site": "none" },
    { "Sec-Fetch-Site": "cross-site" },
  ]) {
    const response = await exportRequest("users", "admin", headers);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "export_origin_required" });
  }
  assert.equal((await exportRequest("toString")).status, 404);
  for (const query of ["from=2025-02-29", "from=0000-01-01", "from=2025-07-10&to=2025-07-09", "from=2025-07-09&from=2025-07-10", "unexpected=1"]) {
    assert.equal((await exportRequest(`users?${query}`)).status, 400, query);
  }
  assert.equal((await request("/api/pages/exports")).status, 200);
  assert.deepEqual(await audit(), []);

  const [host, banned, pending, before, after] = f.accounts;
  const displayName = '\n\u00a0\u2009=أحمد, "اسم"\r\nاسم';
  const categoryName = '@ثقافة, "اسم"';
  await owner.query("UPDATE categories SET name_ar=$2 WHERE id=$1", [selections[0].categoryId, categoryName]);

  const room = await f.create();
  const started = await f.call("POST", `/rooms/${room.roomId}/games`,
    { expectedRoomVersion: room.roomVersion, expectedReadyGeneration: room.readyGeneration }, { control: room.control });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const { gameId, gameVersion } = started.body;
  const played = await f.call("POST", `/games/${gameId}/commands`,
    { name: "open_question", expectedGameVersion: gameVersion, boardPosition: 1, questionPosition: 1 }, { control: room.control });
  assert.equal(played.status, 200, JSON.stringify(played.body));
  await owner.query("UPDATE categories SET name_ar='New name' WHERE id=$1", [selections[0].categoryId]);

  const dayStart = "2025-07-08T21:00:00.000000Z"; // Midnight Cairo during daylight saving.
  await owner.query("UPDATE accounts SET display_name=$2, created_at=$3 WHERE id=$1", [host, displayName, dayStart]);
  await owner.query("UPDATE accounts SET display_name=$2, created_at='2025-07-09 20:59:59.999999+00' WHERE id=$1",
    [banned, "حسن member@example.test +20 (123) 456 7890 +٢٠\u00a0١٢٣\u2009٤٥٦\u202f٧٨٩٠ x +20\u2011100\u200e555\u200f1234 x 010/123/45678 x 010_123_45678 x ٠١٠٫١٢٣٬٤٥٦٧٨"]);
  await owner.query("UPDATE accounts SET state='deletion_pending', created_at=$2 WHERE id=$1", [pending, dayStart]);
  const deletedAccount = randomUUID();
  await owner.query("INSERT INTO accounts(id,state,created_at,deleted_at) VALUES($1,'deleted',$2,now())", [deletedAccount, dayStart]);
  await owner.query("UPDATE accounts SET created_at='2025-07-08 20:59:59.999999+00' WHERE id=$1", [before]);
  await owner.query("UPDATE accounts SET created_at='2025-07-09 21:00:00+00' WHERE id=$1", [after]);
  const banAudit = randomUUID();
  await owner.query("INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key) VALUES($1,$2,'account.ban','account',$3,$4)",
    [banAudit, staffIds.admin, banned, randomUUID()]);
  await owner.query("INSERT INTO account_bans(id,account_id,reason,banned_by,audit_event_id) VALUES($1,$2,'Fixture',$3,$4)",
    [randomUUID(), banned, staffIds.admin, banAudit]);

  const otherNames = ["\u00a0\u2009+SUM(A1)", "-SUM(A1)", "@NOW()", "\tunsafe", "\runsafe"];
  for (const [n, name] of otherNames.entries()) {
    await owner.query("INSERT INTO accounts(id,display_name,phone_e164,phone_verified_at,created_at) VALUES($1,$2,$3,now(),$4)",
      [randomUUID(), name, `+20112345000${n}`, dayStart]);
  }

  const { raw, rows: users } = await download("users", range, "admin", { Origin: origin });
  assert.equal(users.length, 9);
  assert.ok(raw.includes(`"'${displayName.replaceAll('"', '""')}"`));
  const hosted = users.find((row) => row.account_id === host);
  assert.match(hosted.last_game_at_utc, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.deepEqual(hosted, {
    account_id: host, display_name: `'${displayName}`, state: "active", created_at_utc: dayStart,
    token_balance: "2", games_hosted: "1", first_game_at_utc: hosted.last_game_at_utc,
    last_game_at_utc: hosted.last_game_at_utc,
  });
  assert.deepEqual(users.filter((row) => row.account_id === banned).map(({ state, display_name, games_hosted, first_game_at_utc }) =>
    [state, display_name, games_hosted, first_game_at_utc]), [["banned", "حسن [redacted] [redacted] [redacted] x [redacted] x [redacted] x [redacted] x [redacted]", "0", "not captured"]]);
  assert.equal(users.find((row) => row.account_id === deletedAccount).display_name, "not captured");
  assert.equal(users.find((row) => row.account_id === deletedAccount).state, "deleted");
  assert.equal(users.find((row) => row.account_id === pending).state, "deletion_pending");
  for (const name of otherNames) assert.ok(users.some((row) => row.display_name === `'${name}`));

  const { rows: gameData } = await download("games");
  assert.equal(gameData.length, 1);
  const { started_at_utc: startedAt, ...game } = gameData[0];
  assert.match(startedAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
  assert.equal(startedAt, users.find((row) => row.account_id === host).first_game_at_utc);
  assert.deepEqual(game, {
    game_id: gameId, room_id: room.roomId, host_account_id: host,
    category_names_ar: JSON.stringify([categoryName, "Category 2", "Category 3", "Category 4", "Category 5", "Category 6"]),
    ended_at_utc: "not captured", status: "active", team_count: "2", questions_played: "1",
  });

  const [published, archived, unaudited] = selections.map((selection) => selection.packId);
  await owner.query("UPDATE question_packs SET archived_at=now() WHERE id=$1", [archived]);
  for (const date of [dayStart, "2025-07-09T12:00:00.000001Z"]) {
    await owner.query("INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,created_at) VALUES($1,$2,'content.pack.publish','pack',$3,$4,$5)",
      [randomUUID(), staffIds.admin, published, randomUUID(), date]);
  }
  const { rows: packs } = await download("packs", "", "super_admin", { "Sec-Fetch-Site": "same-origin" });
  assert.equal(packs.length, 6);
  assert.deepEqual(packs.filter((row) => row.pack_id === published).map(({ category_name_ar, question_count, times_played, last_published_at_utc }) =>
    [category_name_ar, question_count, times_played, last_published_at_utc]), [["New name", "6", "1", "2025-07-09T12:00:00.000001Z"]]);
  assert.equal(packs.find((row) => row.pack_id === archived).status, "archived");
  assert.equal(packs.find((row) => row.pack_id === archived).times_played, "0");
  assert.equal(packs.find((row) => row.pack_id === unaudited).last_published_at_utc, "not captured");

  const promo = randomUUID(), freeOrder = randomUUID(), gift = randomUUID(), native = randomUUID(), product = randomUUID();
  await owner.query("BEGIN");
  try {
    await owner.query("INSERT INTO promotions(id,code,discount_bps,eligible_bundle_quantity,starts_at,ends_at) VALUES($1,'WIN20251225',10000,1,now()-interval '1 day',now()+interval '1 day')", [promo]);
    await owner.query(`INSERT INTO token_orders(id,buyer_account_id,order_kind,beneficiary_account_id,token_quantity,
      currency,pricing_version,base_unit_price_minor,quantity_discount_bps,list_subtotal_minor,quantity_discount_minor,
      offer_subtotal_minor,additional_discount_kind,additional_discount_bps,additional_discount_minor,total_minor,
      idempotency_key,request_digest,applied_promotion_id,applied_promotion_trigger,payment_state,settlement_kind,zero_total_accepted_at,settled_at)
      VALUES ($1,$2,'personal',$2,1,'EGP',1,12345,0,12345,0,12345,'promo_code',10000,12345,0,$3,$4,$5,'code','not_required','zero_cost',now(),now())`,
      [freeOrder, host, randomUUID(), randomBytes(32), promo]);
    await owner.query(`INSERT INTO promo_usages(order_id,promotion_id,buyer_account_id,state,consumed_at,
      buyer_phone_fingerprint,phone_fingerprint_key_version) VALUES ($1,$2,$3,'consumed',now(),$4,1)`, [freeOrder, promo, host, randomBytes(32)]);
    await owner.query(`INSERT INTO token_ledger_entries(id,account_id,entry_kind,amount,idempotency_key,source_order_id,source_order_settlement_kind)
      VALUES ($1,$2,'credit',1,$3,$4,'zero_cost')`, [randomUUID(), host, randomUUID(), freeOrder]);
    await owner.query("COMMIT");
  } catch (error) {
    await owner.query("ROLLBACK");
    throw error;
  }
  await owner.query(`INSERT INTO token_orders(id,buyer_account_id,order_kind,token_quantity,currency,pricing_version,
    base_unit_price_minor,quantity_discount_bps,list_subtotal_minor,quantity_discount_minor,offer_subtotal_minor,
    additional_discount_kind,additional_discount_bps,additional_discount_minor,total_minor,idempotency_key,request_digest,recipient_phone_e164)
    VALUES ($1,$2,'gift',2,'EGP',1,10001,1000,20002,2000,18002,'gift',500,900,17102,$3,$4,'+201230099999')`,
    [gift, host, randomUUID(), randomBytes(32)]);
  await owner.query(`INSERT INTO store_products(id,provider,application_id,provider_product_id,token_quantity,updated_by_staff_id,created_at,updated_at)
      VALUES($1,'google_play','app.sahsah','tokens_1',1,$2,now(),now())`, [product, staffIds.admin]);
  await owner.query(`INSERT INTO token_orders(id,buyer_account_id,order_kind,beneficiary_account_id,token_quantity,purchase_channel,store_product_id,idempotency_key,request_digest)
      VALUES($1,$2,'personal',$2,1,'google_play',$3,$4,$5)`, [native, host, product, randomUUID(), randomBytes(32)]);

  const { rows: payments } = await download("payments");
  assert.equal(payments.length, 3);
  const byId = (id) => payments.find((row) => row.order_id === id);
  assert.deepEqual(Object.values(byId(freeOrder)).slice(4), ["1", "123.45", "123.45", "0.00", "EGP", "WIN20251225", "not_required", "zero_cost"]);
  assert.equal(byId(gift).beneficiary_account_id, "not captured");
  assert.deepEqual(Object.values(byId(gift)).slice(4), ["2", "200.02", "29.00", "171.02", "EGP", "", "pending", "unsettled"]);
  assert.deepEqual(Object.values(byId(native)).slice(5, 9), Array(4).fill("not captured"));
  assert.equal((await download("payments", range)).rows.length, 0);

  assert.deepEqual(await audit(), [
    ["users", "admin", 9, "2025-07-09"],
    ["games", "admin", 1, null],
    ["packs", "super_admin", 6, null],
    ["payments", "admin", 3, null],
    ["payments", "admin", 0, "2025-07-09"],
  ].map(([kind, role, rowCount, day]) => ({
    action_code: `export.${kind}`, staff_account_id: staffIds[role],
    details: { rowCount, capped: false, filters: { from: day, to: day, timezone: "Africa/Cairo" } },
  })));
});

test("CSV caps at 50,000 data rows and pages through tied timestamps without duplicates", { timeout: 240_000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const { download, request } = await startAdmin(t, f);
  const { rowLimit } = await (await request("/api/pages/exports")).json();
  assert.equal(rowLimit, 50_000);
  await f.owner.query(`INSERT INTO accounts(id,display_name,phone_e164,phone_verified_at,created_at)
    SELECT lpad(n::text,32,'0')::uuid,'Synthetic','+20155'||lpad(n::text,7,'0'),now(),'2025-07-09 00:00:00.123456+00'
    FROM generate_series(1,$1::int) n`, [rowLimit + 1]);
  const { rows, response } = await download("users", range);
  assert.equal(rows.length, rowLimit);
  assert.equal(response.headers.get("x-export-capped"), "true");
  assert.match(response.headers.get("content-disposition"), /sahsah-users-capped\.csv/);
  assert.equal(new Set(rows.map((row) => row.account_id)).size, rowLimit);
  assert.equal(rows.at(-1).account_id, "00000000-0000-0000-0000-000000050000");
  const { rows: audit } = await f.owner.query("SELECT details FROM staff_audit_events WHERE action_code='export.users'");
  assert.deepEqual(audit, [{ details: { rowCount: rowLimit, capped: true, filters: { from: "2025-07-09", to: "2025-07-09", timezone: "Africa/Cairo" } } }]);
});

test("An active export leaves the admin dashboard available, refuses a concurrent export and a failed export frees the slot", { timeout: 240_000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const { request, exportRequest, download, database } = await startAdmin(t, f);
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const transaction = database.transaction.bind(database);
  t.mock.method(database, "transaction", (work) => transaction(async (tx) => {
    entered.resolve();
    await release.promise;
    return work(tx);
  }), { times: 1 });

  const first = download("users");
  try {
    await Promise.race([entered.promise, first.then(() => assert.fail("Export finished before its transaction was paused"))]);
    assert.equal((await request("/api/pages/exports", "super_admin")).status, 200);
    const concurrent = await exportRequest("payments", "super_admin");
    assert.equal(concurrent.status, 429);
    assert.deepEqual(await concurrent.json(), { error: "export_busy" });
  } finally {
    release.resolve();
    await first;
  }
  assert.deepEqual((await f.owner.query("SELECT action_code FROM staff_audit_events WHERE target_kind='export'")).rows,
    [{ action_code: "export.users" }]);
  await download("payments", "", "super_admin");

  // A failed export must release the slot. Sign-in limits are per process, so this shares the app above.
  t.mock.method(database, "transaction", () => Promise.reject(new Error("Injected export failure")), { times: 1 });
  assert.equal((await exportRequest("users", "super_admin")).status, 500);
  await download("users", "", "super_admin");
});

test("CSV export skips work if the client disconnected before the close listener", async () => {
  for (const [aborted, destroyed] of [[true, false], [false, true]]) {
    const req = { aborted, params: { kind: "users" }, query: {} };
    const res = { destroyed, once: () => assert.fail("Close listener attached after disconnect") };
    await downloadExport({}, "staff", req, res);
  }
});
