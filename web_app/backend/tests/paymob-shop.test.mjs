import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { GameplayRuntime } from "../dist/gameplay/platform/runtime.js";
import { readPaymobConfig } from "../dist/gameplay/shop/paymob.js";
import { WhatsAppSender } from "../dist/gameplay/sign-in/whatsapp.js";
import { gameplayFixture } from "./gameplay/fixture.mjs";

const config = {
  PAYMOB_SECRET_KEY: "egy_sk_test_mock",
  PAYMOB_PUBLIC_KEY: "egy_pk_test_mock",
  PAYMOB_HMAC_SECRET: "mock-hmac",
  PAYMOB_API_KEY: "mock-api-key",
  PAYMOB_CARD_INTEGRATION_ID: "41",
  PAYMOB_WALLET_INTEGRATION_ID: "42",
  PAYMOB_API_BASE: "https://paymob.example.invalid",
  PAYMOB_CALLBACK_BASE: "https://shop-api.example.invalid",
  PAYMOB_RETURN_BASE: "http://localhost:3000",
};

function transaction(orderId, overrides = {}) {
  return {
    amount_cents: 10000, created_at: "2026-12-08T01:02:03.000000", currency: "EGP",
    error_occured: false, has_parent_transaction: false, id: orderId + 1000,
    integration_id: 41, is_3d_secure: true, is_auth: false, is_capture: false,
    is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: orderId },
    owner: 34, pending: false, source_data: { pan: "2346", sub_type: "MasterCard", type: "card" }, success: true,
    ...overrides,
  };
}

function signature(t) {
  const values = [
    t.amount_cents, t.created_at, t.currency, t.error_occured, t.has_parent_transaction, t.id,
    t.integration_id, t.is_3d_secure, t.is_auth, t.is_capture, t.is_refunded,
    t.is_standalone_payment, t.is_voided, t.order.id, t.owner, t.pending,
    t.source_data.pan, t.source_data.sub_type, t.source_data.type, t.success,
  ];
  return createHmac("sha512", config.PAYMOB_HMAC_SECRET).update(values.join("")).digest("hex");
}

function mockPaymob(t) {
  const realFetch = globalThis.fetch;
  const intentions = [];
  const inquiries = [];
  const inquiryReplies = new Map();
  const provider = { intentions, inquiries, inquiryReplies, intentionTimeout: false };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (!String(url).startsWith(config.PAYMOB_API_BASE)) return realFetch(url, init);
    const data = JSON.parse(init.body);
    switch (new URL(url).pathname) {
      case "/v1/intention/": {
        assert.equal(init.headers.Authorization, `Token ${config.PAYMOB_SECRET_KEY}`);
        const id = 500 + intentions.length;
        intentions.push({ id, data });
        if (provider.intentionTimeout) throw new DOMException("Mock provider timeout", "TimeoutError");
        return Response.json({ id: `pi_test_${id}`, intention_order_id: id, client_secret: `checkout_test_${id}` });
      }
      case "/api/auth/tokens":
        assert.deepEqual(data, { api_key: config.PAYMOB_API_KEY });
        await provider.onAuth?.();
        return Response.json({ token: "mock-token" });
      case "/api/ecommerce/orders/transaction_inquiry": {
        assert.equal(data.auth_token, "mock-token");
        const ref = data.order_id ?? data.merchant_order_id;
        inquiries.push(ref);
        const reply = inquiryReplies.get(ref);
        return reply ? Response.json(reply) : new Response(null, { status: 404 });
      }
      default: assert.fail("Unexpected provider endpoint");
    }
  });
  return provider;
}

test("sandbox configuration validates official test keys and refuses live keys", () => {
  assert.deepEqual(readPaymobConfig(config).config.integrations, [41, 42]);
  for (const [key, live] of [
    ["PAYMOB_SECRET_KEY", "sk_live_example"], ["PAYMOB_SECRET_KEY", "skl_example"],
    ["PAYMOB_PUBLIC_KEY", "egy_pk_live_example"], ["PAYMOB_PUBLIC_KEY", "pkl_example"],
  ]) assert.deepEqual(readPaymobConfig({ ...config, [key]: live }), { reason: "PAYMOB_LIVE_KEYS_REJECTED" });
  assert.equal(readPaymobConfig({ ...config, PAYMOB_CARD_INTEGRATION_ID: "4.1" }).config, undefined);
  assert.deepEqual(readPaymobConfig({ ...config, PAYMOB_WALLET_INTEGRATION_ID: "" }).config.integrations, [41]);
  assert.deepEqual(readPaymobConfig({ ...config, PAYMOB_API_KEY: "", PAYMOB_CALLBACK_BASE: "http://localhost:3001" }),
    { reason: "PAYMOB_INQUIRY_KEY_REQUIRED_LOCALLY" });
});

test("Paymob checkout, proof, replay, inquiry and gifted payment over HTTP", { timeout: 120000 }, async (t) => {
  Object.assign(process.env, config, { SHOP_PROMO_PHONE_KEY: randomBytes(32).toString("base64") });
  const provider = mockPaymob(t);
  const { intentions, inquiries, inquiryReplies } = provider;

  const f = await gameplayFixture(t, { hosts: 2, tokens: 1 });
  const order = (body = { quantity: 1 }, options) => f.call("POST", "/shop/orders", body, options);
  const status = (id, options) => f.call("GET", `/shop/orders/${id}`, undefined, options);
  const callback = (obj, hmac = signature(obj)) => fetch(`${f.base}/payments/paymob/callback?hmac=${hmac}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "TRANSACTION", obj }),
  });
  const count = async (relation) => Number((await f.owner.query(`SELECT count(*) FROM ${relation}`)).rows[0].count);
  const credits = () => count("token_ledger_entries WHERE source_order_id IS NOT NULL");
  const balance = async (id) => (await f.owner.query("SELECT token_balance FROM accounts WHERE id=$1", [id])).rows[0].token_balance;

  const operationId = randomUUID();
  const [first, repeated] = await Promise.all([order(undefined, { operationId }), order(undefined, { operationId })]);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.deepEqual(repeated.body, first.body);
  assert.equal((await order(undefined, { operationId })).body.checkoutUrl, first.body.checkoutUrl);
  assert.equal(first.body.paymentState, "pending");
  assert.match(first.body.checkoutUrl, /^https:\/\/eg\.checkout\.paymob\.com\/\?publicKey=egy_pk_test_mock&clientSecret=checkout_test_500$/);
  assert.equal(intentions.length, 1);
  const [{ data }] = intentions;
  assert.equal(data.amount, 10000);
  assert.deepEqual(data.payment_methods, [41, 42]);
  assert.deepEqual(data.billing_data, { first_name: "Player", last_name: "NA", phone_number: "+201230000000", email: "test@test.com" });
  assert.equal(data.notification_url, config.PAYMOB_CALLBACK_BASE + "/api/v1/payments/paymob/callback");
  assert.equal(data.redirection_url, config.PAYMOB_CALLBACK_BASE + "/api/v1/payments/paymob/return/" + first.body.orderId);
  const [attempt] = (await f.owner.query("SELECT * FROM payment_attempts")).rows;
  assert.equal(attempt.special_reference, data.special_reference);
  assert.ok(!attempt.checkout_credentials_ciphertext.includes(Buffer.from("checkout_test_500")));
  assert.equal(await count("token_orders"), 1);
  assert.equal(await count("payment_attempts"), 1);
  const paid = transaction(500);

  assert.equal((await status(first.body.orderId, { account: 1 })).status, 404);
  assert.equal((await status(first.body.orderId, { authorization: "" })).status, 401);
  assert.equal(inquiries.length, 0);
  assert.equal((await callback(paid, "0".repeat(128))).status, 401);
  assert.equal(await count("payment_events"), 0);
  assert.equal(await count("payment_reconciliation_cases"), 0);
  assert.equal(await credits(), 0);

  const { order: providerOrder, source_data: source, ...flat } = paid;
  const query = new URLSearchParams({
    ...flat, order_id: providerOrder.id, "source_data.pan": source.pan, "source_data.sub_type": source.sub_type,
    "source_data.type": source.type, hmac: signature(paid),
  });
  const redirectUrl = `${f.base}/payments/paymob/return/${first.body.orderId}?${query}`;
  const redirected = await fetch(redirectUrl, { redirect: "manual" });
  assert.equal(redirected.status, 303);
  assert.equal(redirected.headers.get("location"), `http://localhost:3000/tokens/checkout?order=${first.body.orderId}`);
  assert.equal((await fetch(redirectUrl.replace("success=true", "success=false"), { redirect: "manual" })).status, 401);
  assert.equal(await count("payment_events"), 0, "the browser redirect records no financial evidence");
  assert.equal(await credits(), 0);

  const waiting = { ...paid, pending: true };
  assert.equal((await callback(waiting)).status, 204);
  assert.equal((await status(first.body.orderId)).body.status, "pending");
  assert.equal((await status(first.body.orderId)).body.status, "pending");
  assert.equal(inquiries.length, 1, "inquiry is throttled per order");
  assert.equal(await credits(), 0);
  assert.equal((await callback({ ...paid, success: false })).status, 204);
  assert.deepEqual((await status(first.body.orderId)).body, {
    orderId: first.body.orderId, isGift: false, status: "declined", checkoutUrl: first.body.checkoutUrl,
  });
  const fresh = await order();
  assert.equal(fresh.status, 409);
  assert.equal(fresh.body.code, "SHOP_ORDER_ALREADY_PENDING");
  assert.equal(fresh.body.orderId, first.body.orderId);
  assert.equal(intentions.length, 1);
  assert.equal(await credits(), 0);
  const deliveries = await Promise.all([callback(paid), callback(paid)]);
  assert.deepEqual(deliveries.map((res) => res.status), [204, 204]);
  assert.equal(await count("payment_events"), 3);
  assert.equal(await credits(), 1);
  assert.deepEqual((await status(first.body.orderId)).body, {
    orderId: first.body.orderId, isGift: false, status: "paid", tokensCredited: 1, balance: 2,
  });
  assert.equal((await callback({ ...paid, id: 1999 })).status, 204);
  assert.equal((await status(first.body.orderId)).body.status, "needs_review");
  assert.equal(await credits(), 1);
  assert.equal((await callback({ ...paid, is_refunded: true })).status, 204);
  assert.equal(await credits(), 1, "reversal preserves an already accepted ledger credit");
  assert.equal((await balance(f.accounts[0])), 2);
  assert.equal((await callback(transaction(999))).status, 204);

  const mismatch = await order();
  assert.equal((await callback(transaction(501, { amount_cents: 9999 }))).status, 204);
  assert.equal((await status(mismatch.body.orderId)).body.status, "needs_review");
  assert.equal(await credits(), 1);
  assert.deepEqual((await f.owner.query("SELECT case_type FROM payment_reconciliation_cases ORDER BY case_type")).rows.map((r) => r.case_type),
    ["amount_currency_mismatch", "payment_reversal", "second_successful_payment", "unmatched_reference"]);

  provider.intentionTimeout = true;
  const lostId = randomUUID();
  const lost = await order({ quantity: 2 }, { operationId: lostId });
  assert.equal(lost.status, 201);
  assert.equal(lost.body.checkoutUrl, undefined);
  assert.equal((await order({ quantity: 2 }, { operationId: lostId })).body.orderId, lost.body.orderId);
  assert.equal(intentions.length, 3);
  const reference = intentions.at(-1).data.special_reference;
  assert.equal((await f.owner.query("SELECT state FROM payment_attempts WHERE order_id=$1", [lost.body.orderId])).rows[0].state, "unknown");
  assert.equal((await status(lost.body.orderId)).body.status, "pending");
  assert.equal(await credits(), 1);
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id=$1", [lost.body.orderId]);
  inquiryReplies.set(reference, transaction(502, { amount_cents: 20000, order: { id: 502, merchant_order_id: reference } }));
  assert.equal((await status(lost.body.orderId)).body.status, "paid");
  assert.equal((await f.owner.query("SELECT count(*) FROM payment_events WHERE verification_method='authenticated_inquiry' AND state='processed'")).rows[0].count, "1");
  assert.equal(await credits(), 2);
  assert.equal((await callback(transaction(502, { amount_cents: 20000 }))).status, 204);
  assert.equal(await credits(), 2);
  provider.intentionTimeout = false;

  assert.equal((await order({ quantity: 1, gift: { phone: "01230000000" } })).body.code, "SHOP_SELF_GIFT");
  await f.owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at)
    VALUES ($1, 'SMALL', 500, 1, now() - interval '1 day', now() + interval '1 day'),
           ($2, 'LARGE', 2000, 1, now() - interval '1 day', now() + interval '1 day')`, [randomUUID(), randomUUID()]);
  const gift = { phone: "٠١٢٣٠٠٠٠٠٠١" };
  assert.equal((await order({ quantity: 1, gift: { ...gift, note: "مبروك" } })).body.code, "INVALID_INPUT");
  const gifted = await order({ quantity: 1, gift, promoCode: "SMALL" });
  assert.equal(gifted.status, 201, JSON.stringify(gifted.body));
  assert.equal(gifted.body.quote.giftReductionMinor, 1000);
  assert.equal(gifted.body.quote.promoReductionMinor, 0);
  const [bound] = (await f.owner.query("SELECT beneficiary_account_id, gift_note FROM token_orders WHERE id=$1", [gifted.body.orderId])).rows;
  assert.deepEqual(bound, { beneficiary_account_id: f.accounts[1], gift_note: null });
  assert.equal((await callback(transaction(503, { amount_cents: 9000, integration_id: 42 }))).status, 204);
  const promoGift = await order({ quantity: 1, gift, promoCode: "LARGE" });
  assert.equal(promoGift.body.quote.promoReductionMinor, 2000);
  assert.equal((await f.owner.query("SELECT state FROM promo_usages WHERE order_id=$1", [promoGift.body.orderId])).rows[0].state, "held");
  assert.equal((await callback(transaction(504, { amount_cents: 8000 }))).status, 204);
  assert.equal((await f.owner.query("SELECT state FROM promo_usages WHERE order_id=$1", [promoGift.body.orderId])).rows[0].state, "consumed");
  assert.equal(await balance(f.accounts[1]), 3);
  assert.deepEqual((await status(gifted.body.orderId)).body, {
    orderId: gifted.body.orderId, isGift: true, status: "paid", recipientPhone: "+201230000001", giftCredited: true,
  });

  const refund = transaction(503, {
    id: 2503, amount_cents: 500, integration_id: 42, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: 1503,
  });
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=clock_timestamp() WHERE order_id=$1", [gifted.body.orderId]);
  const pendingRefund = { ...refund, pending: true };
  assert.equal((await callback(pendingRefund)).status, 503, "an unavailable follow-up asks Paymob to retry");
  inquiryReplies.set("503", pendingRefund);
  assert.equal((await callback(pendingRefund)).status, 204, "exact redelivery retries during the cooldown");
  assert.equal((await status(gifted.body.orderId)).body.status, "paid");
  assert.equal((await f.owner.query("SELECT outcome FROM payment_transactions WHERE provider_transaction_id='2503'")).rows[0].outcome, "pending");
  inquiryReplies.set("503", refund);
  assert.equal((await callback(refund)).status, 204);
  assert.deepEqual((await f.owner.query(`SELECT action.transaction_kind, parent.provider_transaction_id
    FROM payment_transactions action JOIN payment_transactions parent ON parent.id=action.parent_transaction_id
    WHERE action.provider_transaction_id='2503'`)).rows, [{ transaction_kind: "refund", provider_transaction_id: "1503" }]);
  assert.equal(await balance(f.accounts[1]), 3);

  // An inquiry that authenticates another transaction cannot confirm this callback, but it ends the retries.
  const stray = transaction(504, { id: 2504, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false });
  inquiryReplies.set("504", transaction(504, { amount_cents: 8000 }));
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=clock_timestamp() WHERE order_id=$1", [promoGift.body.orderId]);
  const before = inquiries.length;
  assert.equal((await callback(stray)).status, 204);
  assert.equal(inquiries.length, before + 1, "the follow-up inquiry bypasses the cooldown");
  const strayCases = () => f.owner.query(`SELECT e.state, c.case_type FROM payment_events e JOIN payment_reconciliation_cases c ON c.payment_event_id=e.id
    WHERE e.provider_transaction_id='2504'`);
  assert.deepEqual((await strayCases()).rows, [{ state: "needs_review", case_type: "unverified_payment_action" }]);
  assert.equal((await callback(stray)).status, 204);
  assert.equal(inquiries.length, before + 1, "an exact redelivery does not repeat a settled follow-up");
  assert.equal((await strayCases()).rows.length, 1);

  const original = transaction(504, { amount_cents: 8000 });
  for (const [n, amount, expected] of [[1, 100, 100], [2, 8000, 8000], [3, 400, 8000], [4, 0, 8000]]) {
    inquiryReplies.set("504", { ...original, refunded_amount_cents: amount });
    assert.equal((await callback({ ...original, created_at: String(n), is_standalone_payment: false })).status, 204);
    const result = (await f.owner.query("SELECT outcome, refunded_minor FROM payment_transactions WHERE provider_transaction_id='1504'")).rows[0];
    assert.deepEqual(result, { outcome: "voided", refunded_minor: String(expected) });
  }

  // Block two real adapter inquiries and check that neither owns a gameplay slot.
  const pending = await Promise.all([3, 4, 5].map((quantity) => order({ quantity })));
  const released = Promise.withResolvers();
  const budgetFull = Promise.withResolvers();
  let started = 0;
  provider.onAuth = async () => {
    if (++started === 2) budgetFull.resolve();
    await released.promise;
  };
  const polls = pending.map((result) => status(result.body.orderId));
  try {
    await budgetFull.promise;
    assert.equal(f.app.get(GameplayRuntime).scheduler.stats().running, 0);
    assert.equal((await f.call("GET", "/site")).status, 200);
    assert.equal(started, 2);
  } finally {
    released.resolve();
    await Promise.all(polls);
  }
  assert.equal(started, 3);

  // Only a recent open order blocks a fresh key; an older one stays payable but does not trap the buyer.
  assert.equal((await order({ quantity: 3 })).body.code, "SHOP_ORDER_ALREADY_PENDING");
  await f.owner.query(`UPDATE payment_attempts SET created_at = created_at - interval '31 minutes' WHERE order_id=$1`, [pending[0].body.orderId]);
  // Accepted order intent is immutable, so age it past the window with the guard briefly off.
  await f.owner.query("ALTER TABLE token_orders DISABLE TRIGGER USER");
  try {
    await f.owner.query(`UPDATE token_orders SET created_at = created_at - interval '31 minutes' WHERE id=$1`, [pending[0].body.orderId]);
  } finally {
    await f.owner.query("ALTER TABLE token_orders ENABLE TRIGGER USER");
  }
  const again = await order({ quantity: 3 });
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.notEqual(again.body.orderId, pending[0].body.orderId);
  assert.equal((await order({ quantity: 4 })).body.orderId, pending[1].body.orderId);
});

test("polling a paid gift claims only its own Paymob attempt and delivers once on verified sign-in", { timeout: 120000 }, async (t) => {
  const project = "sahsah-test";
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(process.env, config, {
    GAMEPLAY_IDENTITY_JWKS_URL: "https://firebase.example.invalid/keys",
    GAMEPLAY_IDENTITY_AUDIENCE: project,
    GAMEPLAY_IDENTITY_ISSUER: `https://securetoken.google.com/${project}`,
    FIREBASE_SERVICE_ACCOUNT_JSON: Buffer.from(JSON.stringify({
      project_id: project,
      client_email: "test@example.invalid",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    })).toString("base64"),
    OTP_MAC_KEYS: `1:${randomBytes(32).toString("base64")}`,
    OTP_MAC_KEY_VERSION: "1",
    WHATSAPP_GRAPH_VERSION: "v27.0",
    WHATSAPP_PHONE_NUMBER_ID: "123",
    WHATSAPP_ACCESS_TOKEN: "mock-token",
    WHATSAPP_OTP_TEMPLATE_NAME: "sign_in",
  });
  const { intentions, inquiries, inquiryReplies } = mockPaymob(t);
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const phone = "+201001101234";
  let otp;
  t.mock.method(f.app.get(WhatsAppSender), "send", async (_config, recipient, code) => {
    assert.equal(recipient, phone);
    otp = code;
    return { messageId: "wamid.test-gift" };
  });

  const personal = await f.call("POST", "/shop/orders", { quantity: 1 });
  const gift = await f.call("POST", "/shop/orders", { quantity: 1, gift: { phone } });
  for (const response of [personal, gift]) {
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.paymentState, "pending");
  }
  assert.equal(gift.body.quote.totalMinor, 9000);

  const [personalIntention, giftIntention] = intentions;
  const poll = (orderId) => f.call("GET", `/shop/orders/${orderId}`);
  inquiryReplies.set(String(personalIntention.id), transaction(personalIntention.id));
  inquiryReplies.set(String(giftIntention.id), transaction(giftIntention.id, { amount_cents: 9000 }));
  assert.equal((await poll(personal.body.orderId)).body.status, "paid");
  assert.deepEqual(inquiries, [String(personalIntention.id)]);

  // Age the settled attempt past the cooldown without sleeping.
  const [aged] = (await f.owner.query(`UPDATE payment_attempts
    SET last_inquired_at = clock_timestamp() - interval '30 seconds'
    WHERE order_id = $1 AND state = 'paid' RETURNING last_inquired_at::text AS last_inquired_at`, [personal.body.orderId])).rows;
  assert.ok(aged);
  const paid = await poll(gift.body.orderId);
  const [afterPoll] = (await f.owner.query(`SELECT last_inquired_at::text AS last_inquired_at
    FROM payment_attempts WHERE order_id = $1`, [personal.body.orderId])).rows;
  assert.deepEqual({ reference: inquiries.at(-1), ...afterPoll }, {
    reference: String(giftIntention.id), last_inquired_at: aged.last_inquired_at,
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.deepEqual(paid.body, { orderId: gift.body.orderId, isGift: true, status: "paid", recipientPhone: phone, giftCredited: false });
  assert.deepEqual((await poll(gift.body.orderId)).body, paid.body);
  assert.deepEqual(inquiries, [String(personalIntention.id), String(giftIntention.id)]);

  const giftOrder = async () => (await f.owner.query(`SELECT payment_state, beneficiary_account_id
    FROM token_orders WHERE id = $1`, [gift.body.orderId])).rows[0];
  const credits = async () => (await f.owner.query(`SELECT account_id, amount
    FROM token_ledger_entries WHERE source_order_id = $1`, [gift.body.orderId])).rows;
  assert.equal((await f.owner.query(`SELECT count(*)::int AS count FROM payment_events e
    JOIN payment_attempts a ON a.id = e.attempt_id WHERE a.order_id = $1
    AND e.verification_method = 'authenticated_inquiry' AND e.state = 'processed'`, [gift.body.orderId])).rows[0].count, 1);
  assert.deepEqual(await giftOrder(), { payment_state: "paid", beneficiary_account_id: null });
  assert.deepEqual(await credits(), []);

  const callback = (obj) => fetch(`${f.base}/payments/paymob/callback?hmac=${signature(obj)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "TRANSACTION", obj }),
  });
  const declinedVoid = transaction(giftIntention.id, {
    id: 2501, amount_cents: 9000, has_parent_transaction: true, is_standalone_payment: false,
    is_void: true, parent_transaction: giftIntention.id + 1000, success: true, error_occured: true,
  });
  inquiryReplies.set(String(giftIntention.id), declinedVoid);
  assert.equal((await callback(declinedVoid)).status, 204);
  assert.equal((await poll(gift.body.orderId)).body.status, "paid");

  const reversed = await f.call("POST", "/shop/orders", { quantity: 2, gift: { phone } });
  assert.equal(reversed.status, 201);
  const reversedIntention = intentions.at(-1).id;
  assert.equal((await callback(transaction(reversedIntention, { amount_cents: 18000 }))).status, 204);
  const child = transaction(reversedIntention, {
    id: 2502, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: reversedIntention + 1000,
  });
  inquiryReplies.set(String(reversedIntention), child);
  assert.equal((await callback(child)).status, 204);
  const [review] = (await f.owner.query("SELECT id FROM payment_reconciliation_cases WHERE order_id=$1 AND case_type='payment_reversal'", [reversed.body.orderId])).rows;
  const auditId = randomUUID();
  await f.owner.query(`INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,reason)
    SELECT $1,id,'payment_case.review','payment_reconciliation_case',$2,$3,'Reviewed reversal' FROM staff_accounts`,
  [auditId, review.id, randomUUID()]);
  await f.owner.query("UPDATE payment_reconciliation_cases SET state='resolved', resolved_at=now(), resolution_audit_event_id=$1 WHERE id=$2", [auditId, review.id]);

  const requestSignIn = (path, body) => f.call("POST", `/sign-in/${path}`, body, { authorization: "" });
  const sent = await requestSignIn("codes", { phone });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const verified = await requestSignIn("verifications", { challengeId: sent.body.challengeId, code: otp });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.equal(verified.body.outcome, "profile_required");
  const signUp = { signUpTicket: verified.body.signUpTicket, displayName: "Gift Recipient" };
  const firstSignIn = await requestSignIn("accounts", signUp);
  assert.equal(firstSignIn.status, 200, `Sign-up response status for gift: ${firstSignIn.body.code ?? "unknown"}`);
  assert.equal(firstSignIn.body.outcome, "signed_in");
  const { accountId, tokenBalance } = firstSignIn.body.account;
  assert.equal(tokenBalance, 1);
  assert.deepEqual(await giftOrder(), { payment_state: "paid", beneficiary_account_id: accountId });
  assert.equal((await poll(gift.body.orderId)).body.giftCredited, true);
  assert.equal((await poll(reversed.body.orderId)).body.giftCredited, false);
  // A fresh operation runs the claim path again rather than returning the first receipt.
  const repeated = await requestSignIn("accounts", signUp);
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.body.account, firstSignIn.body.account);
  assert.deepEqual(await credits(), [{ account_id: accountId, amount: 1 }]);
});
