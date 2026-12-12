import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { exportJWK, SignJWT } from "jose";
import { createApplication } from "../dist/application.js";
import { GameplayRuntime } from "../dist/gameplay/platform/runtime.js";
import { existingIdentity } from "../dist/gameplay/platform/integrations.js";
import { log } from "../dist/gameplay/platform/logging.js";
import { configureSignIn } from "../dist/gameplay/sign-in/config.js";
import { SignInProofs } from "../dist/gameplay/sign-in/proofs.js";
import { WhatsAppSender } from "../dist/gameplay/sign-in/whatsapp.js";
import { cluster } from "./database/cluster.mjs";

const project = "sa7sa7-prod";
const jwksUrl = "https://firebase-jwks.example.invalid/keys";
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const identityEnv = {
  GAMEPLAY_IDENTITY_JWKS_URL: jwksUrl,
  GAMEPLAY_IDENTITY_AUDIENCE: project,
  GAMEPLAY_IDENTITY_ISSUER: `https://securetoken.google.com/${project}`,
};
const env = {
  ...identityEnv,
  FIREBASE_SERVICE_ACCOUNT_JSON: Buffer.from(JSON.stringify({
    project_id: project,
    client_email: "test@example.invalid",
    private_key: pair.privateKey.export({ type: "pkcs8", format: "pem" }),
  })).toString("base64"),
  OTP_MAC_KEYS: `1:${randomBytes(32).toString("base64")}`,
  OTP_MAC_KEY_VERSION: "1",
  WHATSAPP_GRAPH_VERSION: "v27.0",
  WHATSAPP_PHONE_NUMBER_ID: "123",
  WHATSAPP_ACCESS_TOKEN: "mock-token",
  WHATSAPP_OTP_TEMPLATE_NAME: "sign_in",
};
// Optional: welcome grants are off without it, so it stays out of the required settings above.
const welcomeEnv = { ...env, WELCOME_PHONE_KEY: randomBytes(32).toString("base64") };

async function idToken(accountId, claims = {}) {
  return new SignJWT({ account_id: accountId, auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_provider: "custom" }, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test-key", typ: "JWT" })
    .setIssuer(identityEnv.GAMEPLAY_IDENTITY_ISSUER).setAudience(project)
    .setSubject(accountId).setIssuedAt().setExpirationTime("5m").sign(pair.privateKey);
}

const jwks = { keys: [{ ...await exportJWK(pair.publicKey), alg: "RS256", kid: "test-key", use: "sig" }] };
const invalidPhones = ["+20223456789", "+442071234567", "+44 7400 123456", "+99912345678"];

test("Firebase-shaped ID token works with the real verifier and three env settings", async (t) => {
  const reads = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), jwksUrl);
    return Response.json(jwks);
  });
  const verify = existingIdentity(identityEnv);
  const accountId = randomUUID();
  const token = await idToken(accountId);
  const verified = await verify(token);
  assert.equal(verified.accountId, accountId);
  assert.ok(verified.expiresAt > Date.now());
  assert.equal(await verify(await idToken(accountId, { account_id: "bad-claim" })), undefined);
  assert.equal(reads.mock.callCount(), 1);
});

test("phone-mode configuration defaults and fail-fast validation", async (t) => {
  const config = configureSignIn(env);
  t.after(() => config.close());
  assert.equal(config.dailyCap, 50);
  assert.equal(config.templateLanguage, "ar");
  for (const key of Object.keys(env).filter((name) => name !== "GAMEPLAY_IDENTITY_JWKS_URL")) {
    const incomplete = { ...env };
    delete incomplete[key];
    assert.throws(() => configureSignIn(incomplete), new RegExp(key));
  }
  const nextKey = `2:${randomBytes(32).toString("base64")}`;

  // Welcome fingerprints use their own secret: absent means grants are off with one warning, not a failed boot.
  const warn = t.mock.method(log, "warn");
  const without = configureSignIn(env);
  t.after(() => without.close());
  assert.equal(without.welcomeKey, undefined);
  assert.equal(new SignInProofs(without).welcomePhoneFingerprint("+201000000001"), undefined);
  assert.deepEqual(warn.mock.calls.map((call) => call.arguments[1]), [{ code: "WELCOME_GRANTS_DISABLED" }]);
  const configured = configureSignIn(welcomeEnv);
  t.after(() => configured.close());
  assert.equal(warn.mock.callCount(), 1);

  // Rotating or removing sign-in keys never changes a phone's fingerprint.
  const rotated = configureSignIn({ ...welcomeEnv, OTP_MAC_KEYS: nextKey, OTP_MAC_KEY_VERSION: "2" }); // key 1 revoked
  t.after(() => rotated.close());
  const fingerprint = new SignInProofs(configured).welcomePhoneFingerprint("+201000000001");
  assert.equal(fingerprint.length, 32);
  assert.deepEqual(new SignInProofs(rotated).welcomePhoneFingerprint("+201000000001"), fingerprint);
  assert.notDeepEqual(new SignInProofs(configured).welcomePhoneFingerprint("+201000000002"), fingerprint);

  for (const bad of ["not base64!", randomBytes(31).toString("base64"), env.OTP_MAC_KEYS.slice(2)])
    assert.throws(() => configureSignIn({ ...env, WELCOME_PHONE_KEY: bad }), /WELCOME_PHONE_KEY/);
});

test("code MAC binds phone, challenge and version and ticket expires or rejects tampering", () => {
  const proofs = new SignInProofs({ versions: new Map([[1, randomBytes(32)], [2, randomBytes(32)]]), keyVersion: 2 });
  const id = randomUUID(), phone = "+201000000001", code = "012345";
  const mac = proofs.code(1, id, phone, code);
  for (const args of [[2, id, phone, code], [1, randomUUID(), phone, code], [1, id, "+201000000002", code], [1, id, phone, "012346"]])
    assert.notDeepEqual(proofs.code(...args), mac);
  const expires = Date.now() + 15 * 60_000;
  const ticket = proofs.ticket(2, id, phone, expires);
  assert.deepEqual(proofs.readTicket(ticket, expires - 1), { challengeId: id, phone, expiresAt: expires });
  assert.equal(proofs.readTicket(ticket, expires), undefined);
  assert.equal(proofs.readTicket(ticket.replace(/^2/, "1"), expires - 1), undefined);
  for (const invalidPhone of invalidPhones)
    assert.equal(proofs.readTicket(proofs.ticket(2, id, invalidPhone, expires), expires - 1), undefined);
});

test("WhatsApp uses the pinned template payload, maps provider codes and never retries", async (t) => {
  const replies = [
    Response.json({ messages: [{ id: "wamid.mock" }] }),
    Response.json({ error: { code: 131030, message: "irrelevant detail" } }, { status: 400 }),
    Response.json({ error: { code: 131026 } }, { status: 400 }),
    Response.json({ error: { code: 999 } }, { status: 502 }),
  ];
  const stub = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://graph.facebook.com/v27.0/123/messages");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Authorization, "Bearer mock-token");
    assert.deepEqual(JSON.parse(options.body), {
      messaging_product: "whatsapp", recipient_type: "individual", to: "201000000001", type: "template",
      template: { name: "sign_in", language: { code: "ar" }, components: [
        { type: "body", parameters: [{ type: "text", text: "001123" }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "001123" }] },
      ] },
    });
    if (replies.length === 0) throw new DOMException("mock timeout", "TimeoutError");
    return replies.shift();
  });
  const sender = new WhatsAppSender();
  const config = configureSignIn(env);
  t.after(() => config.close());
  const send = () => sender.send(config, "+201000000001", "001123");
  assert.deepEqual(await send(), { messageId: "wamid.mock" });
  assert.deepEqual(await send(), { code: "OTP_RECIPIENT_UNREACHABLE" });
  assert.deepEqual(await send(), { code: "OTP_RECIPIENT_UNREACHABLE" });
  assert.deepEqual(await send(), { code: "OTP_DELIVERY_FAILED" });
  assert.deepEqual(await send(), { code: "OTP_DELIVERY_FAILED" });
  assert.equal(stub.mock.callCount(), 5);
});

const phone = (n) => `+2010${String(n).padStart(8, "0")}`;
const assertProblem = (result, status, code) => {
  assert.equal(result.status, status, JSON.stringify(result.body));
  assert.equal(result.body.code, code);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
};

test("phone sign-in HTTP and PostgreSQL lifecycle", { timeout: 120000 }, async (t) => {
  const cleanup = [];
  const pg = await cluster({ after: (fn) => cleanup.push(fn) });
  const owner = await pg.database("sign_in_test");
  let app;
  t.after(async () => {
    try { await app?.close(); } finally { for (const fn of cleanup) await fn(); }
  });
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = pg.url("sahsah_app", "sign_in_test");
  process.env.TRUSTED_PROXY_HOPS = "1";
  const realFetch = globalThis.fetch;
  let metaCode, sequence = 0;
  const sent = new Map();
  const provider = t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    if (url === jwksUrl) return Response.json(jwks);
    if (!url.startsWith("https://graph.facebook.com/")) return realFetch(input, init);
    const payload = JSON.parse(init.body);
    const id = `wamid.mock${++sequence}`;
    if (metaCode) return Response.json({ error: { code: metaCode } }, { status: 400 });
    sent.set("+" + payload.to, payload.template.components[0].parameters[0].text);
    return Response.json({ messages: [{ id }] });
  });
  let base;
  const start = async () => {
    app = await createApplication({ gameplay: { enabled: true } });
    await app.listen(0, "127.0.0.1");
    base = `${await app.getUrl()}/api/v1`;
  };
  const request = async (path, body, { key = randomUUID(), address = "192.0.2.1", token, method = body === undefined ? "GET" : "POST" } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json", "X-Forwarded-For": address,
        ...(key && { "Idempotency-Key": key }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  const send = (p, options) => request("/sign-in/codes", { phone: p }, options);
  const verify = (challenge, code = sent.get(challenge.phone), options) =>
    request("/sign-in/verifications", { challengeId: challenge.body.challengeId, code }, options);
  const sendCode = async (n, options) => {
    const p = phone(n);
    const result = await send(p, options);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return { ...result, phone: p };
  };
  const age = (id, seconds) => owner.query(`UPDATE phone_verification_challenges
    SET created_at=created_at-make_interval(secs=>$2), sent_at=sent_at-make_interval(secs=>$2),
      expires_at=expires_at-make_interval(secs=>$2) WHERE id=$1`, [id, seconds]);
  const ledger = async (id) => (await owner.query(`SELECT entry_kind, amount, welcome_grant_account_id
    FROM token_ledger_entries WHERE account_id=$1 ORDER BY created_at, id`, [id])).rows;

  await start();
  await t.test("preview discovery and route gating precede request validation and authentication", async () => {
    assert.equal((await request("/site")).body.identityMode, "preview");
    for (const path of ["/sign-in/codes", "/sign-in/verifications", "/sign-in/accounts"])
      assertProblem(await request(path, { unexpected: true }), 404, "NOT_FOUND");
    assertProblem(await request("/me"), 404, "NOT_FOUND");
  });
  await app.close();
  Object.assign(process.env, welcomeEnv);
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  await assert.rejects(createApplication({ gameplay: { enabled: true } }), /WHATSAPP_ACCESS_TOKEN/);
  process.env.WHATSAPP_ACCESS_TOKEN = env.WHATSAPP_ACCESS_TOKEN;
  await start();
  const runtime = app.get(GameplayRuntime);
  const auth = t.mock.method(runtime.signIn.auth, "createCustomToken", async (id, claims) => {
    assert.deepEqual(claims, { account_id: id });
    return `mock-custom-token-${randomUUID()}`;
  });

  const accountId = randomUUID();
  await owner.query("INSERT INTO accounts(id, display_name, phone_e164, phone_verified_at) VALUES($1,'Known',$2,now())", [accountId, phone(1)]);
  await t.test("send, validation, cooldown, replay and existing-account verification", async () => {
    assertProblem(await send("01000000001"), 400, "INVALID_PHONE");
    assertProblem(await request("/sign-in/codes", { phone: phone(1), extra: true }), 400, "INVALID_INPUT");
    assertProblem(await send(phone(1), { key: null }), 400, "INVALID_INPUT");
    assertProblem(await request("/sign-in/codes", { phone: "x".repeat(17000) }), 413, "BODY_TOO_LARGE");
    const key = randomUUID();
    const issued = await sendCode(1, { key });
    assert.equal(issued.body.codeLength, 6);
    assert.equal(Date.parse(issued.body.expiresAt) - Date.parse(issued.body.resendAfter), 240000);
    assert.equal(issued.headers.get("cache-control"), "private, no-store");
    assert.match(sent.get(issued.phone), /^[0-9]{6}$/);
    const row = (await owner.query("SELECT * FROM phone_verification_challenges WHERE id=$1", [issued.body.challengeId])).rows[0];
    assert.equal(row.otp_mac.length, 32);
    assert.equal(row.provider_message_id, "wamid.mock1");
    assert.equal(row.sent_at.toISOString(), new Date(Date.parse(issued.body.expiresAt) - 300000).toISOString());
    assert.deepEqual((await send(issued.phone, { key })).body, issued.body);
    assert.equal(sequence, 1);
    assertProblem(await send(phone(2), { key }), 409, "OPERATION_CONFLICT");
    const cooldown = await send(issued.phone);
    assertProblem(cooldown, 429, "RESEND_TOO_SOON");
    assert.equal(cooldown.body.retryAt, issued.body.resendAfter);

    const verifyKey = randomUUID();
    const first = await verify(issued, undefined, { key: verifyKey });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.outcome, "signed_in");
    assert.deepEqual(first.body.account, { accountId, displayName: "Known", avatarKey: null, phone: phone(1), preferredLocale: "ar", tokenBalance: 0 });
    const replay = await verify(issued, undefined, { key: verifyKey });
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.body.account, first.body.account);
    assert.notEqual(replay.body.customToken, first.body.customToken);
    assert.equal(auth.mock.callCount(), 2);
    assertProblem(await verify(issued), 410, "CODE_EXPIRED");
    assert.deepEqual(await ledger(accountId), []);
  });

  await t.test("wrong guesses are idempotent, exhaustion, expiry and superseding are distinct", async () => {
    const wrong = (p) => sent.get(p) === "000000" ? "111111" : "000000";
    const issued = await sendCode(2);
    const key = randomUUID();
    for (const remaining of [4, 4, 3, 2, 1]) {
      const result = await verify(issued, wrong(issued.phone), remaining === 4 ? { key } : {});
      assertProblem(result, 422, "CODE_INCORRECT");
      assert.equal(result.body.attemptsRemaining, remaining);
    }
    assertProblem(await verify(issued, wrong(issued.phone)), 410, "CODE_ATTEMPTS_EXHAUSTED");
    assertProblem(await verify(issued), 410, "CODE_ATTEMPTS_EXHAUSTED");

    const expired = await sendCode(3);
    await age(expired.body.challengeId, 301);
    assertProblem(await verify(expired), 410, "CODE_EXPIRED");

    const old = await sendCode(4);
    const oldCode = sent.get(old.phone);
    await age(old.body.challengeId, 61);
    await sendCode(4);
    assertProblem(await verify(old, oldCode), 410, "CODE_EXPIRED");
  });

  await t.test("provider failures invalidate challenges and replay without another send", async () => {
    for (const [n, error, status, code] of [
      [5, 131030, 422, "OTP_RECIPIENT_UNREACHABLE"], [6, 131026, 422, "OTP_RECIPIENT_UNREACHABLE"],
      [7, 999, 502, "OTP_DELIVERY_FAILED"],
    ]) {
      metaCode = error;
      const key = randomUUID();
      assertProblem(await send(phone(n), { key }), status, code);
      const calls = sequence;
      assertProblem(await send(phone(n), { key }), status, code);
      assert.equal(sequence, calls);
      const [row] = (await owner.query("SELECT sent_at, invalidated_at FROM phone_verification_challenges WHERE phone_e164=$1", [phone(n)])).rows;
      assert.ok(row.invalidated_at);
      assert.equal(row.sent_at, null);
    }
    metaCode = undefined;
  });

  await t.test("new-number sign-up credits one welcome token and a gift across a race and receipt replay", async () => {
    process.env.SHOP_PROMO_PHONE_KEY = randomBytes(32).toString("base64");
    await owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at)
      VALUES ($1, 'FREEGIFT', 10000, 2, now() - interval '1 day', now() + interval '1 day')`, [randomUUID()]);
    const gift = await request("/shop/orders", {
      quantity: 2, promoCode: "FREEGIFT", gift: { phone: phone(8) },
    }, { token: await idToken(accountId) });
    assert.equal(gift.status, 201, JSON.stringify(gift.body));
    assert.equal(gift.body.paymentState, "not_required");
    assert.equal((await owner.query("SELECT count(*) FROM payment_attempts")).rows[0].count, "0");
    assert.equal((await owner.query("SELECT count(*) FROM token_ledger_entries WHERE source_order_id=$1", [gift.body.orderId])).rows[0].count, "0");
    const issued = await sendCode(8);
    const key = randomUUID();
    const profile = await verify(issued, undefined, { key });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
    assert.equal(profile.body.outcome, "profile_required");
    assert.deepEqual((await verify(issued, undefined, { key })).body, profile.body);
    const ticket = profile.body.signUpTicket;
    const expiredTicket = new SignInProofs(runtime.signIn).ticket(1, issued.body.challengeId, issued.phone, Date.now() - 1);
    for (const signUpTicket of [ticket.replace(/^1/, "2"), expiredTicket])
      assertProblem(await request("/sign-in/accounts", { signUpTicket, displayName: "New" }), 410, "SIGN_UP_EXPIRED");
    const body = { signUpTicket: ticket, displayName: "  New  ", preferredLocale: "franco" };
    const signupKey = randomUUID();
    const [created, raced] = await Promise.all([
      request("/sign-in/accounts", body, { key: signupKey }),
      request("/sign-in/accounts", { ...body, displayName: "Other" }),
    ]);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(raced.status, 200, JSON.stringify(raced.body));
    assert.deepEqual(created.body.account, raced.body.account);
    assert.ok(["New", "Other"].includes(created.body.account.displayName));
    assert.equal(created.body.account.preferredLocale, "franco");
    assert.equal(created.body.account.tokenBalance, 3);
    const [db] = (await owner.query("SELECT id, firebase_project_id, firebase_uid, phone_verified_at, token_balance FROM accounts WHERE phone_e164=$1", [issued.phone])).rows;
    assert.equal(db.id, created.body.account.accountId);
    assert.deepEqual((await owner.query("SELECT account_id, amount FROM token_ledger_entries WHERE source_order_id=$1", [gift.body.orderId])).rows,
      [{ account_id: db.id, amount: 2 }]);
    assert.equal(db.firebase_uid, db.id);
    assert.equal(db.firebase_project_id, project);
    assert.ok(db.phone_verified_at);
    assert.equal(db.token_balance, 3);
    const replay = await request("/sign-in/accounts", body, { key: signupKey });
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.body.account, created.body.account);
    assert.notEqual(replay.body.customToken, created.body.customToken);
    assert.deepEqual((await ledger(db.id)).filter((row) => row.welcome_grant_account_id), [{ entry_kind: "credit", amount: 1, welcome_grant_account_id: db.id }]);
    const receipts = await owner.query("SELECT result FROM sign_in_receipts WHERE operation_id IN ($1,$2)", [key, signupKey]);
    assert.equal(receipts.rows.length, 2);
    const json = JSON.stringify(receipts.rows);
    assert.ok(!json.includes(issued.phone) && !json.includes("Token") && !json.includes("signUpTicket"));
  });

  await t.test("sign-up grants nothing without a verified ticket or without WELCOME_PHONE_KEY", async () => {
    const count = async () => Number((await owner.query("SELECT count(*) FROM welcome_grants")).rows[0].count);
    const before = await count();
    const issued = await sendCode(11, { address: "192.0.2.7" });
    const forged = new SignInProofs({ versions: new Map([[1, randomBytes(32)]]) }).ticket(1, issued.body.challengeId, issued.phone, Date.now() + 60_000);
    for (const signUpTicket of [forged, "garbage", ""])
      assert.ok((await request("/sign-in/accounts", { signUpTicket, displayName: "Nope" }, { address: "192.0.2.7" })).status >= 400);
    assert.equal((await owner.query("SELECT 1 FROM accounts WHERE phone_e164=$1", [issued.phone])).rowCount, 0);
    assert.equal(await count(), before);

    // Sign-in stays available when the key is missing, and the new account is created without a grant.
    const profile = await verify(issued, undefined, { address: "192.0.2.7" });
    assert.equal(profile.body.outcome, "profile_required");
    const key = runtime.signIn.welcomeKey;
    runtime.signIn.welcomeKey = undefined;
    try {
      const result = await request("/sign-in/accounts", { signUpTicket: profile.body.signUpTicket, displayName: "No key" }, { address: "192.0.2.7" });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.equal(result.body.account.tokenBalance, 0);
      assert.deepEqual(await ledger(result.body.account.accountId), []);
      assert.equal(await count(), before);
    } finally { runtime.signIn.welcomeKey = key; }
  });

  await t.test("deleting and recreating an account preserves the phone's welcome grant limit", async () => {
    const address = "192.0.2.6";
    const signup = async () => {
      const issued = await sendCode(9, { address });
      const profile = await verify(issued, undefined, { address });
      assert.equal(profile.status, 200, JSON.stringify(profile.body));
      assert.equal(profile.body.outcome, "profile_required");
      const result = await request("/sign-in/accounts", {
        signUpTicket: profile.body.signUpTicket, displayName: "Welcome player",
      }, { address });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      return { account: result.body.account, challengeId: issued.body.challengeId };
    };
    const { account, challengeId } = await signup();
    const id = account.accountId;
    assert.equal(account.tokenBalance, 1);

    // Complete the database deletion workflow, which keeps the ledger and clears the phone.
    const deletionId = randomUUID();
    await owner.query("BEGIN");
    try {
      await owner.query("INSERT INTO account_deletion_requests(id,account_id,request_key,requested_at) VALUES($1,$2,$3,now())", [deletionId, id, randomUUID()]);
      await owner.query("UPDATE accounts SET state='deletion_pending' WHERE id=$1", [id]);
      await owner.query(`UPDATE account_deletion_requests SET funding_cleared_at=clock_timestamp(),
        state='confirmed', confirmed_bank=1, confirmed_at=clock_timestamp() WHERE id=$1`, [deletionId]);
      await owner.query(`INSERT INTO token_ledger_entries
        (id,account_id,entry_kind,amount,idempotency_key,deletion_request_id,reason_text)
        VALUES($1,$2,'deletion_forfeiture',-1,$3,$4,'Explicit consent')`, [randomUUID(), id, randomUUID(), deletionId]);
      await owner.query(`UPDATE accounts SET state='deleted', deleted_at=clock_timestamp(), display_name=NULL,
        phone_e164=NULL, phone_verified_at=NULL, firebase_uid=NULL, firebase_project_id=NULL WHERE id=$1`, [id]);
      await owner.query("UPDATE account_deletion_requests SET state='completed', completed_at=clock_timestamp() WHERE id=$1", [deletionId]);
      await owner.query("COMMIT");
    } catch (error) {
      await owner.query("ROLLBACK");
      throw error;
    }
    await age(challengeId, 61);

    const { account: recreated } = await signup();
    assert.notEqual(recreated.accountId, id);
    assert.equal(recreated.tokenBalance, 0);
    assert.deepEqual(await ledger(recreated.accountId), []);
    assert.deepEqual(await ledger(id), [
      { entry_kind: "credit", amount: 1, welcome_grant_account_id: id },
      { entry_kind: "deletion_forfeiture", amount: -1, welcome_grant_account_id: null },
    ]);
  });

  await t.test("mode discovery, /me, and bans through the real identity path", async () => {
    assert.equal((await request("/site")).body.identityMode, "phone");
    assertProblem(await request("/me"), 401, "UNAUTHENTICATED");
    assertProblem(await request("/me", undefined, { token: "g.bad" }), 401, "UNAUTHENTICATED");
    const token = await idToken(accountId);
    const me = await request("/me", undefined, { token });
    assert.equal(me.status, 200, JSON.stringify(me.body));
    assert.deepEqual(me.body, { accountId, displayName: "Known", avatarKey: null, phone: phone(1), preferredLocale: "ar", tokenBalance: 0 });
    const funded = randomUUID(), granter = randomUUID(), grant = randomUUID();
    await owner.query("INSERT INTO accounts(id, display_name, phone_e164, phone_verified_at) VALUES($1,'Funded',$2,now())", [funded, phone(90)]);
    await owner.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash) VALUES($1,'admin','sign-in@example.invalid','fixture')", [granter]);
    await owner.query("INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,reason) VALUES($1,$2,'token_grant','account',$3,$4,'Balance fixture')", [grant, granter, funded, randomUUID()]);
    await owner.query("INSERT INTO token_ledger_entries(id,account_id,entry_kind,amount,idempotency_key,staff_audit_event_id,reason_text) VALUES($1,$2,'credit',4,$3,$4,'Balance fixture')", [randomUUID(), funded, randomUUID(), grant]);
    assert.equal((await request("/me", undefined, { token: await idToken(funded) })).body.tokenBalance, 4, "/me reads the ledger balance");
    const profile = { displayName: "Renamed", avatarKey: "cat" };
    const saved = await request("/accounts/me", profile, { token, method: "PATCH" });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body, profile);
    assert.deepEqual((await request("/me", undefined, { token })).body, { ...me.body, ...profile });

    const staff = randomUUID(), audit = randomUUID();
    await owner.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash) VALUES($1,'admin','mock@example.invalid','dummy')", [staff]);
    await owner.query("INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,reason) VALUES($1,$2,'account.ban','account',$3,$4,'Test ban')", [audit, staff, accountId, randomUUID()]);
    await owner.query("INSERT INTO account_bans(id,account_id,reason,banned_by,audit_event_id) VALUES($1,$2,'Test ban',$3,$4)", [randomUUID(), accountId, staff, audit]);
    const calls = sequence;
    assertProblem(await send(phone(1)), 403, "ACCOUNT_BANNED");
    assertProblem(await request("/me", undefined, { token }), 403, "ACCOUNT_BANNED");
    assert.equal(sequence, calls);
  });

  await t.test("international mobiles receive codes and invalid phones create no receipt or challenge", async () => {
    const address = "192.0.2.5";
    const calls = sequence;
    const countWrites = async () => (await owner.query(`SELECT
      (SELECT count(*) FROM sign_in_receipts) AS receipts,
      (SELECT count(*) FROM phone_verification_challenges) AS challenges`)).rows[0];
    const before = await countWrites();
    for (const invalidPhone of invalidPhones)
      assertProblem(await send(invalidPhone, { address }), 400, "INVALID_PHONE");
    assert.equal(sequence, calls);
    assert.deepEqual(await countWrites(), before);

    const uk = "+447400123456";
    for (const mobile of [uk, "+12015550123", "+966501234567"]) {
      const result = await send(mobile, { address });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.match(sent.get(mobile), /^[0-9]{6}$/);
      if (mobile === uk) {
        const profile = await verify({ ...result, phone: mobile });
        assert.equal(profile.status, 200, JSON.stringify(profile.body));
        assert.equal(profile.body.outcome, "profile_required");
        const signup = await request("/sign-in/accounts", { signUpTicket: profile.body.signUpTicket, displayName: "International" });
        assert.equal(signup.status, 200, JSON.stringify(signup.body));
        assert.equal(signup.body.account.phone, uk);
      }
    }
    assert.equal(sequence, calls + 3);
  });

  await t.test("per-phone, per-address and global caps, including after restart", async () => {
    for (let i = 0; i < 5; i++) {
      const issued = await sendCode(10, { address: "192.0.2.2" });
      await age(issued.body.challengeId, 61 + (5 - i) * 60);
    }
    const limited = await send(phone(10), { address: "192.0.2.2" });
    assertProblem(limited, 429, "PHONE_DAILY_LIMIT");
    assert.ok(Date.parse(limited.body.retryAt) > Date.now());
    for (let i = 20; i < 30; i++) await sendCode(i, { address: "192.0.2.3" });
    assertProblem(await send(phone(30), { address: "192.0.2.3" }), 429, "RATE_LIMITED");
    await app.close();
    process.env.WHATSAPP_OTP_DAILY_CAP = "1";
    await start();
    assertProblem(await send(phone(31), { address: "192.0.2.4" }), 503, "OTP_SENDING_PAUSED");
    assert.ok(provider.mock.callCount() > sequence);
  });
});
