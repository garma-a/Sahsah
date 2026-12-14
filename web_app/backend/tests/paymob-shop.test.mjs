import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { log } from "../dist/gameplay/platform/logging.js";
import { GameplayRuntime } from "../dist/gameplay/platform/runtime.js";
import { ShopPayments } from "../dist/gameplay/shop/payments.js";
import { Paymob, readPaymobConfig } from "../dist/gameplay/shop/paymob.js";
import { WhatsAppSender } from "../dist/gameplay/sign-in/whatsapp.js";
import { gameplayFixture } from "./gameplay/fixture.mjs";

const config = {
  PAYMOB_MODE: "test",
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

const liveConfig = {
  ...config,
  PAYMOB_MODE: "live",
  PAYMOB_SECRET_KEY: "opaque-secret",
  PAYMOB_PUBLIC_KEY: "opaque-public",
  PAYMOB_RETURN_BASE: "https://shop.example.invalid",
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
  const exactInquiries = [];
  const inquiryReplies = new Map();
  const transactionReplies = new Map();
  const provider = { intentions, inquiries, exactInquiries, inquiryReplies, transactionReplies, intentionTimeout: false };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (!String(url).startsWith(config.PAYMOB_API_BASE)) return realFetch(url, init);
    const pathname = new URL(url).pathname;
    if (pathname.startsWith("/api/acceptance/transactions/")) {
      assert.equal(init?.method, "GET");
      assert.equal(init?.headers?.Authorization, "Bearer mock-token");
      const id = pathname.split("/").at(-1);
      exactInquiries.push(id);
      const reply = transactionReplies.get(id);
      return reply instanceof Response ? reply : reply ? Response.json(reply) : new Response(null, { status: 404 });
    }
    const data = init?.body ? JSON.parse(init.body) : undefined;
    switch (pathname) {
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

test("Paymob defaults to test mode and rejects unknown modes", () => {
  const { PAYMOB_MODE, ...unset } = config;
  assert.equal(readPaymobConfig(unset).config.mode, "test");
  assert.equal(readPaymobConfig({ ...config, PAYMOB_MODE: "" }).config.mode, "test");
  assert.deepEqual(readPaymobConfig({ ...liveConfig, PAYMOB_MODE: "LIVE" }), { reason: "PAYMOB_CONFIG_INVALID" });
  assert.deepEqual(readPaymobConfig({ ...liveConfig, PAYMOB_MODE }), { reason: "PAYMOB_CONFIG_INVALID" });
});

test("sandbox configuration validates official test keys and refuses live keys", () => {
  assert.deepEqual(readPaymobConfig(config).config.integrations, [41, 42]);
  for (const [key, live] of [
    ["PAYMOB_SECRET_KEY", "sk_live_example"], ["PAYMOB_SECRET_KEY", "skl_example"],
    ["PAYMOB_PUBLIC_KEY", "egy_pk_live_example"], ["PAYMOB_PUBLIC_KEY", "pkl_example"],
  ]) assert.deepEqual(readPaymobConfig({ ...config, [key]: live }), { reason: "PAYMOB_LIVE_KEYS_REJECTED" });
  assert.equal(readPaymobConfig({ ...config, PAYMOB_CARD_INTEGRATION_ID: "4.1" }).config, undefined);
  assert.deepEqual(readPaymobConfig({ ...config, PAYMOB_WALLET_INTEGRATION_ID: "" }).config.integrations, [41]);
  assert.deepEqual(readPaymobConfig({ ...config, PAYMOB_API_KEY: "", PAYMOB_CALLBACK_BASE: "http://localhost:3001" }),
    { reason: "PAYMOB_INQUIRY_KEY_REQUIRED" });
});

test("live Paymob accepts distinct opaque keys and requires HTTPS for both origins", () => {
  assert.equal(readPaymobConfig(liveConfig).config.mode, "live");
  for (const overrides of [
    { PAYMOB_PUBLIC_KEY: liveConfig.PAYMOB_SECRET_KEY },
    { PAYMOB_SECRET_KEY: "two words" },
    { PAYMOB_PUBLIC_KEY: " space" },
    { PAYMOB_CALLBACK_BASE: "http://localhost:3001" },
    { PAYMOB_RETURN_BASE: "http://localhost:3000" },
  ]) assert.deepEqual(readPaymobConfig({ ...liveConfig, ...overrides }), { reason: "PAYMOB_CONFIG_INVALID" });
});

test("live Paymob refuses test pairs, mixed pairs and test API keys", () => {
  const { PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY } = config;
  for (const overrides of [
    { PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY },
    { PAYMOB_SECRET_KEY },
    { PAYMOB_PUBLIC_KEY },
    { PAYMOB_API_KEY: "api_TeSt_mock" },
  ]) assert.deepEqual(readPaymobConfig({ ...liveConfig, ...overrides }), { reason: "PAYMOB_TEST_KEYS_IN_LIVE_MODE" });
});

test("Paymob logs only the mode on success or the reason on failure", (t) => {
  t.mock.property(process, "env", { ...process.env, ...liveConfig });
  const info = t.mock.method(log, "info", () => {});
  const warn = t.mock.method(log, "warn", () => {});
  new Paymob();
  assert.deepEqual(info.mock.calls.map(c => c.arguments), [["shop.paymob.config", { mode: "live" }]]);
  assert.equal(warn.mock.callCount(), 0);
  process.env.PAYMOB_API_KEY = "api_test_mock";
  new Paymob();
  assert.equal(info.mock.callCount(), 1);
  assert.deepEqual(warn.mock.calls.map(c => c.arguments), [["shop.paymob.config", { code: "PAYMOB_TEST_KEYS_IN_LIVE_MODE" }]]);
});

test("Paymob checkout, proof, replay, inquiry and gifted payment over HTTP", { timeout: 120000 }, async (t) => {
  Object.assign(process.env, config, { SHOP_PROMO_PHONE_KEY: randomBytes(32).toString("base64") });
  const provider = mockPaymob(t);
  const { intentions, inquiries, exactInquiries, inquiryReplies, transactionReplies } = provider;

  const f = await gameplayFixture(t, { hosts: 3, tokens: 1 });
  const order = (body = { quantity: 1 }, options) => f.call("POST", "/shop/orders", body, options);
  assert.ok(f.app.get(ShopPayments).timer, "a configured server schedules recovery");
  const status = (id, options) => f.call("GET", `/shop/orders/${id}`, undefined, options);
  const callback = (obj, hmac = signature(obj)) => fetch(`${f.base}/payments/paymob/callback?hmac=${hmac}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "TRANSACTION", obj }),
  });
  const deliver = (obj, reply = obj) => {
    transactionReplies.set(String(obj.id), reply);
    return callback(obj);
  };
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
  // Ambiguous created_at format and boundary-shifted HMAC duplicates are rejected/isolated.
  assert.equal((await callback({ ...paid, created_at: "1" })).status, 401);
  assert.equal((await callback({ ...paid, amount_cents: 100002, created_at: "026-12-08T01:02:03.000000" }, signature(paid))).status, 401);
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
  // The return is presentation only: a tampered signature still lands on the status page and writes nothing.
  const tampered = await fetch(redirectUrl.replace("success=true", "success=false"), { redirect: "manual" });
  assert.deepEqual([tampered.status, tampered.headers.get("location")], [303, `http://localhost:3000/tokens/checkout?order=${first.body.orderId}`]);
  const malformed = await fetch(`${f.base}/payments/paymob/return/not-a-uuid?${query}`, { redirect: "manual" });
  assert.deepEqual([malformed.status, malformed.headers.get("location")], [303, "http://localhost:3000/tokens"]);
  const pricing = await f.call("GET", "/shop/pricing", undefined, { authorization: "" });
  assert.equal(pricing.body.paymentAvailable, true);
  assert.equal(await count("payment_events"), 0, "the browser redirect records no financial evidence");
  assert.equal(await credits(), 0);

  const waiting = { ...paid, pending: true };
  assert.equal((await deliver(waiting)).status, 204);
  assert.equal((await status(first.body.orderId)).body.status, "pending");
  assert.equal((await status(first.body.orderId)).body.status, "pending");
  assert.equal(inquiries.length, 1, "inquiry is throttled per order");
  assert.equal(await credits(), 0);
  assert.equal((await deliver({ ...paid, success: false })).status, 204);
  assert.deepEqual((await status(first.body.orderId)).body, {
    orderId: first.body.orderId, isGift: false, status: "declined", checkoutUrl: first.body.checkoutUrl,
  });
  const fresh = await order();
  assert.equal(fresh.status, 409);
  assert.equal(fresh.body.code, "SHOP_ORDER_ALREADY_PENDING");
  assert.equal(fresh.body.orderId, first.body.orderId);
  assert.equal(intentions.length, 1);
  assert.equal(await credits(), 0);
  // A shifted id/integration_id split sharing the same HMAC cannot poison the genuine callback's fingerprint.
  assert.equal((await callback({ ...paid, id: 15004, integration_id: 1 }, signature(paid))).status, 503);
  transactionReplies.set(String(paid.id), paid);
  const deliveries = await Promise.all([callback(paid), callback(paid)]);
  assert.deepEqual(deliveries.map((res) => res.status), [204, 204]);
  assert.equal(await credits(), 1);
  assert.deepEqual((await status(first.body.orderId)).body, {
    orderId: first.body.orderId, isGift: false, status: "paid", tokensCredited: 1, balance: 2,
  });
  assert.equal((await deliver({ ...paid, id: 1999 })).status, 204);
  assert.equal((await status(first.body.orderId)).body.status, "needs_review");
  assert.equal(await credits(), 1);
  assert.equal((await deliver({ ...paid, is_refunded: true })).status, 204);
  assert.equal(await credits(), 1, "reversal preserves an already accepted ledger credit");
  assert.equal((await balance(f.accounts[0])), 2);
  assert.equal((await deliver(transaction(999))).status, 204);

  const mismatch = await order();
  assert.equal((await deliver(transaction(501, { amount_cents: 9999 }))).status, 204);
  assert.equal((await status(mismatch.body.orderId)).body.status, "needs_review");
  assert.equal(await credits(), 1);
  assert.deepEqual((await f.owner.query("SELECT DISTINCT case_type FROM payment_reconciliation_cases ORDER BY case_type")).rows.map((r) => r.case_type),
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
  // Recovery handles unknown intentions and escalates past 2 minutes.
  await f.owner.query("UPDATE payment_attempts SET created_at = created_at - interval '3 minutes', last_inquired_at = NULL WHERE order_id=$1", [lost.body.orderId]);
  await f.owner.query("ALTER TABLE token_orders DISABLE TRIGGER USER");
  try {
    await f.owner.query("UPDATE token_orders SET created_at = created_at - interval '3 minutes' WHERE id=$1", [lost.body.orderId]);
  } finally {
    await f.owner.query("ALTER TABLE token_orders ENABLE TRIGGER USER");
  }
  await f.app.get(ShopPayments).recover();
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM payment_reconciliation_cases WHERE order_id=$1 AND case_type='intention_outcome_unknown'", [lost.body.orderId])).rows[0].n, 1);
  assert.equal((await status(lost.body.orderId)).body.status, "needs_review");

  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id=$1", [lost.body.orderId]);
  inquiryReplies.set(reference, transaction(502, { amount_cents: 20000, order: { id: 502, merchant_order_id: reference } }));
  assert.equal((await status(lost.body.orderId)).body.status, "needs_review");
  assert.equal((await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [lost.body.orderId])).rows[0].payment_state, "paid");
  assert.equal((await f.owner.query(`SELECT count(*) FROM payment_events e JOIN payment_attempts a ON a.id=e.attempt_id
    WHERE a.order_id=$1 AND e.verification_method='authenticated_inquiry' AND e.state='processed'`, [lost.body.orderId])).rows[0].count, "1");
  assert.equal(await credits(), 2);
  assert.equal((await deliver(transaction(502, { amount_cents: 20000 }))).status, 204);
  assert.equal(await credits(), 2);
  provider.intentionTimeout = false;

  // Resolve the open unmatched/reversal/second-payment review cases on account 0 cleanly.
  assert.equal((await order({ quantity: 1, gift: { phone: "01230000000" } })).body.code, "SHOP_SELF_GIFT");
  await f.owner.query("UPDATE accounts SET state='deletion_pending' WHERE id=$1", [f.accounts[2]]);
  const deletionPhone = (await f.owner.query("SELECT phone_e164 FROM accounts WHERE id=$1", [f.accounts[2]])).rows[0].phone_e164;
  const deletionGift = await order({ quantity: 1, gift: { phone: deletionPhone } });
  assert.equal(deletionGift.status, 201, "deletion_pending recipient is treated identically to an unbound gift");
  assert.equal((await f.owner.query("SELECT beneficiary_account_id FROM token_orders WHERE id=$1", [deletionGift.body.orderId])).rows[0].beneficiary_account_id, null);
  // Settle it so account 0 stays under the open-order cap below.
  assert.equal((await deliver(transaction(intentions.at(-1).id, { amount_cents: 9000 }))).status, 204);

  await f.owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at)
    VALUES ($1, 'SMALL', 500, 1, now() - interval '1 day', now() + interval '1 day'),
           ($2, 'LARGE', 2000, 1, now() - interval '1 day', now() + interval '1 day'),
           ($3, 'FREE5', 10000, 5, now() - interval '1 day', now() + interval '1 day')`, [randomUUID(), randomUUID(), randomUUID()]);
  const gift = { phone: "٠١٢٣٠٠٠٠٠٠١" };
  assert.equal((await order({ quantity: 1, gift: { ...gift, note: "مبروك" } })).body.code, "INVALID_INPUT");
  const gifted = await order({ quantity: 1, gift, promoCode: "SMALL" });
  assert.equal(gifted.status, 201, JSON.stringify(gifted.body));
  assert.equal(gifted.body.quote.giftReductionMinor, 1000);
  assert.equal(gifted.body.quote.promoReductionMinor, 0);
  const [bound] = (await f.owner.query("SELECT beneficiary_account_id, gift_note FROM token_orders WHERE id=$1", [gifted.body.orderId])).rows;
  assert.deepEqual(bound, { beneficiary_account_id: f.accounts[1], gift_note: null });
  assert.equal((await deliver(transaction(504, { amount_cents: 9000, integration_id: 42 }))).status, 204);
  const promoGift = await order({ quantity: 1, gift, promoCode: "LARGE" });
  assert.equal(promoGift.body.quote.promoReductionMinor, 2000);
  assert.equal((await f.owner.query("SELECT state FROM promo_usages WHERE order_id=$1", [promoGift.body.orderId])).rows[0].state, "held");
  assert.equal((await deliver(transaction(505, { amount_cents: 8000 }))).status, 204);
  assert.equal((await f.owner.query("SELECT state FROM promo_usages WHERE order_id=$1", [promoGift.body.orderId])).rows[0].state, "consumed");
  assert.equal(await balance(f.accounts[1]), 3);
  assert.deepEqual((await status(gifted.body.orderId)).body, {
    orderId: gifted.body.orderId, isGift: true, status: "paid", recipientPhone: "+201230000001", giftCredited: true, giftDeliveryBlocked: false,
  });

  const refund = transaction(504, {
    id: 2503, amount_cents: 500, integration_id: 42, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: 1504,
  });
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=clock_timestamp() WHERE order_id=$1", [gifted.body.orderId]);
  const pendingRefund = { ...refund, pending: true };
  assert.equal((await callback(pendingRefund)).status, 503, "an unavailable follow-up asks Paymob to retry");
  transactionReplies.set("2503", pendingRefund);
  assert.equal((await callback(pendingRefund)).status, 204, "exact redelivery retries during the cooldown");
  assert.equal((await status(gifted.body.orderId)).body.status, "paid");
  assert.equal((await f.owner.query("SELECT outcome FROM payment_transactions WHERE provider_transaction_id='2503'")).rows[0].outcome, "pending");
  assert.equal((await deliver(refund)).status, 204);
  assert.deepEqual((await f.owner.query(`SELECT action.transaction_kind, parent.provider_transaction_id
    FROM payment_transactions action JOIN payment_transactions parent ON parent.id=action.parent_transaction_id
    WHERE action.provider_transaction_id='2503'`)).rows, [{ transaction_kind: "refund", provider_transaction_id: "1504" }]);
  assert.equal(await balance(f.accounts[1]), 3);

  // Wrong-ID inquiry response must keep queued (503); authenticating the stray transaction opens unverified_payment_action.
  const stray = transaction(505, { id: 2504, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false });
  transactionReplies.set("2504", transaction(505, { amount_cents: 8000 }));
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=clock_timestamp() WHERE order_id=$1", [promoGift.body.orderId]);
  const before = exactInquiries.length;
  assert.equal((await callback(stray)).status, 503);
  assert.equal(exactInquiries.length, before + 1, "the follow-up inquiry bypasses the cooldown");
  transactionReplies.set("2504", stray);
  assert.equal((await callback(stray)).status, 204);
  const strayCases = () => f.owner.query(`SELECT e.state, c.case_type FROM payment_events e JOIN payment_reconciliation_cases c ON c.payment_event_id=e.id
    WHERE e.provider_transaction_id='2504'`);
  assert.deepEqual((await strayCases()).rows, [{ state: "needs_review", case_type: "unverified_payment_action" }]);
  const settledCalls = exactInquiries.length;
  assert.equal((await callback(stray)).status, 204);
  assert.equal(exactInquiries.length, settledCalls, "an exact redelivery does not repeat a settled follow-up");
  assert.equal((await strayCases()).rows.length, 1);

  const original = transaction(505, { amount_cents: 8000 });
  for (const [n, amount, expected] of [[1, 100, 100], [2, 8000, 8000], [3, 400, 8000], [4, 0, 8000]]) {
    transactionReplies.set(String(original.id), { ...original, refunded_amount_cents: amount });
    assert.equal((await callback({ ...original, created_at: `2026-12-08T01:02:0${n}.000000`, is_standalone_payment: false })).status, 204);
    const result = (await f.owner.query("SELECT outcome, refunded_minor FROM payment_transactions WHERE provider_transaction_id='1505'")).rows[0];
    assert.deepEqual(result, { outcome: "voided", refunded_minor: String(expected) });
  }

  // Block two real adapter inquiries across GET and HEAD and check that neither owns a gameplay slot.
  const pending = await Promise.all([3, 4, 5].map((quantity) => order({ quantity })));
  const released = Promise.withResolvers();
  const budgetFull = Promise.withResolvers();
  let started = 0;
  provider.onAuth = async () => {
    if (++started === 2) budgetFull.resolve();
    await released.promise;
  };
  const polls = [
    status(pending[0].body.orderId),
    fetch(`${f.base}/shop/orders/${pending[1].body.orderId}`, { method: "HEAD", headers: { Authorization: "Bearer a0" } }),
    status(pending[2].body.orderId),
  ];
  try {
    await budgetFull.promise;
    // The third poll may briefly resolve its actor on a gameplay slot; the two blocked inquiries must hold none.
    const scheduler = f.app.get(GameplayRuntime).scheduler;
    for (const deadline = performance.now() + 2000; scheduler.stats().running > 0 && performance.now() < deadline;)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(scheduler.stats().running, 0);
    assert.equal((await f.call("GET", "/site")).status, 200);
    assert.equal(started, 2);
  } finally {
    released.resolve();
    await Promise.all(polls);
  }
  assert.equal(started, 3);

  // Open paid orders keep blocking fresh paid keys even past 30 minutes, while 100% promo codes proceed.
  assert.equal((await order({ quantity: 3 })).body.code, "SHOP_ORDER_ALREADY_PENDING");
  await f.owner.query(`UPDATE payment_attempts SET created_at = created_at - interval '31 minutes' WHERE order_id=$1`, [pending[0].body.orderId]);
  await f.owner.query("ALTER TABLE token_orders DISABLE TRIGGER USER");
  try {
    await f.owner.query(`UPDATE token_orders SET created_at = created_at - interval '31 minutes' WHERE id=$1`, [pending[0].body.orderId]);
  } finally {
    await f.owner.query("ALTER TABLE token_orders ENABLE TRIGGER USER");
  }
  assert.equal((await order({ quantity: 3 })).body.code, "SHOP_ORDER_ALREADY_PENDING");
  const freeDuringPending = await order({ quantity: 5, promoCode: "FREE5" });
  assert.equal(freeDuringPending.status, 201, JSON.stringify(freeDuringPending.body));
  assert.equal(freeDuringPending.body.paymentState, "not_required");
  assert.equal((await order({ quantity: 4 })).body.orderId, pending[1].body.orderId);

  // Account 1 has no open paid orders. An explicit replacement names the exact blocker; any other ID gets the same 409.
  const as1 = (options = {}) => ({ account: 1, ...options });
  const blockerOrder = await order({ quantity: 3 }, as1());
  assert.equal(blockerOrder.status, 201, JSON.stringify(blockerOrder.body));
  const blocker = blockerOrder.body.orderId;
  const blockerIntention = intentions.at(-1).id;
  assert.equal((await order({ quantity: 3 }, as1())).body.orderId, blocker);
  const intentionsBefore = intentions.length;
  for (const wrong of [randomUUID(), pending[1].body.orderId, first.body.orderId]) {
    const refused = await order({ quantity: 3, replacesPendingOrderId: wrong }, as1());
    assert.equal(refused.status, 409);
    assert.deepEqual([refused.body.code, refused.body.orderId], ["SHOP_ORDER_ALREADY_PENDING", blocker]);
  }
  assert.equal((await order({ quantity: 3, replacesPendingOrderId: "not-a-uuid" }, as1())).body.code, "INVALID_INPUT");
  const replaceKey = randomUUID();
  const replacement = await order({ quantity: 3, replacesPendingOrderId: blocker.toUpperCase() }, as1({ operationId: replaceKey }));
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
  assert.notEqual(replacement.body.orderId, blocker);
  assert.deepEqual((await order({ quantity: 3, replacesPendingOrderId: blocker }, as1({ operationId: replaceKey }))).body, replacement.body);
  assert.equal((await order({ quantity: 3 }, as1({ operationId: replaceKey }))).body.code, "OPERATION_CONFLICT");
  assert.equal(intentions.length, intentionsBefore + 1);
  assert.equal((await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [blocker])).rows[0].payment_state, "pending",
    "the replaced order stays open and payable");
  // The newest open order now blocks, and replacing it works the same way.
  const again = await order({ quantity: 3, replacesPendingOrderId: blocker }, as1());
  assert.deepEqual([again.status, again.body.orderId, again.body.reason], [409, replacement.body.orderId, "same_purchase"]);
  const second = await order({ quantity: 3, replacesPendingOrderId: replacement.body.orderId }, as1());
  assert.equal(second.status, 201);
  assert.equal(intentions.length, intentionsBefore + 2);

  // Three open paid orders is the cap: a fourth is refused with the newest, even as an explicit replacement.
  for (const body of [{ quantity: 4 }, { quantity: 3, replacesPendingOrderId: second.body.orderId }]) {
    const capped = await order(body, as1());
    assert.deepEqual([capped.status, capped.body.code, capped.body.orderId, capped.body.reason],
      [409, "SHOP_ORDER_ALREADY_PENDING", second.body.orderId, "open_order_limit"]);
  }
  assert.equal(intentions.length, intentionsBefore + 2);

  // A payment on the replaced order is still processed and credited exactly once, which frees a slot.
  const creditsBefore = await credits();
  assert.equal((await deliver(transaction(blockerIntention, { amount_cents: 30000 }))).status, 204);
  assert.equal(await credits(), creditsBefore + 1);
  assert.equal((await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [blocker])).rows[0].payment_state, "paid");

  // A paid ready checkout with no callback and no status poll is settled by recovery, exactly once,
  // while an unpaid abandoned ready checkout opens no case.
  const silent = await order({ quantity: 4 }, as1());
  assert.equal(silent.status, 201);
  const silentIntention = intentions.at(-1).id;
  inquiryReplies.set(String(silentIntention), transaction(silentIntention, { amount_cents: 40000 }));
  await f.owner.query("ALTER TABLE token_orders DISABLE TRIGGER USER");
  try {
    await f.owner.query("UPDATE token_orders SET created_at = created_at - interval '2 hours' WHERE id=$1", [silent.body.orderId]);
  } finally {
    await f.owner.query("ALTER TABLE token_orders ENABLE TRIGGER USER");
  }
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id = ANY($1::uuid[])",
    [[silent.body.orderId, pending[0].body.orderId]]);
  const inquiriesBefore = inquiries.length;
  const silentCredits = await credits();
  await f.app.get(ShopPayments).recover();
  assert.equal(inquiries.at(inquiriesBefore), String(silentIntention), "recovery inquired the silent checkout first");
  assert.equal((await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [silent.body.orderId])).rows[0].payment_state, "paid");
  assert.equal(await credits(), silentCredits + 1);
  await f.app.get(ShopPayments).recover();
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id=$1", [silent.body.orderId]);
  assert.equal((await status(silent.body.orderId, { account: 1 })).body.status, "paid");
  assert.equal((await deliver(transaction(silentIntention, { amount_cents: 40000 }))).status, 204);
  assert.equal(await credits(), silentCredits + 1, "later evidence never credits the order again");
  assert.equal(inquiries.at(inquiriesBefore + 1), String((await f.owner.query(`SELECT r.provider_reference FROM payment_provider_references r
    JOIN payment_attempts a ON a.id=r.attempt_id WHERE a.order_id=$1 AND r.reference_kind='order'`, [pending[0].body.orderId])).rows[0].provider_reference),
  "the next pass gives the next aged ready checkout its turn");
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM payment_reconciliation_cases WHERE order_id=$1", [pending[0].body.orderId])).rows[0].n, 0);

  // A personal order whose funding was already refunded is reviewed, never credited.
  const refundedFirst = await order({ quantity: 5 }, as1());
  assert.equal(refundedFirst.status, 201, JSON.stringify(refundedFirst.body));
  const refundedIntention = intentions.at(-1).id;
  const refundedSale = transaction(refundedIntention, { amount_cents: 50000 });
  const refundedCredits = await credits();
  assert.equal((await deliver({ ...refundedSale, pending: true })).status, 204);
  assert.equal((await deliver(transaction(refundedIntention, {
    id: 2600, amount_cents: 50000, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: refundedSale.id,
  }))).status, 204);
  assert.equal((await deliver(refundedSale)).status, 204);
  assert.equal(await credits(), refundedCredits);
  assert.equal((await f.owner.query(`SELECT count(*)::int AS n FROM payment_reconciliation_cases
    WHERE order_id=$1 AND case_type='payment_reversed_before_delivery'`, [refundedFirst.body.orderId])).rows[0].n, 1);

  // Only open orders from the last 24 hours count toward the cap.
  const ageOrders = async (ids, interval) => {
    await f.owner.query("ALTER TABLE token_orders DISABLE TRIGGER USER");
    try {
      await f.owner.query("UPDATE token_orders SET created_at = created_at - $2::interval WHERE id = ANY($1::uuid[])", [ids, interval]);
    } finally {
      await f.owner.query("ALTER TABLE token_orders ENABLE TRIGGER USER");
    }
  };
  const third = await order({ quantity: 6 }, as1());
  assert.equal(third.status, 201, JSON.stringify(third.body));
  const thirdIntention = intentions.at(-1).id;
  const full = await order({ quantity: 7 }, as1());
  assert.deepEqual([full.status, full.body.orderId, full.body.reason], [409, third.body.orderId, "open_order_limit"]);
  const samePurchase = await order({ quantity: 6 }, as1());
  assert.deepEqual([samePurchase.status, samePurchase.body.orderId, samePurchase.body.reason], [409, third.body.orderId, "same_purchase"]);
  await ageOrders([replacement.body.orderId, second.body.orderId], "25 hours");
  const afterDay = await order({ quantity: 7 }, as1());
  assert.equal(afterDay.status, 201, "checkouts older than a day stop counting");
  const afterDayIntention = intentions.at(-1).id;

  // A candidate whose processing throws does not block the next candidate on the next pass.
  await ageOrders([third.body.orderId], "3 hours");
  await ageOrders([afterDay.body.orderId], "2 hours");
  await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id = ANY($1::uuid[])",
    [[third.body.orderId, afterDay.body.orderId]]);
  inquiryReplies.set(String(thirdIntention), transaction(thirdIntention, { amount_cents: 60000 }));
  inquiryReplies.set(String(afterDayIntention), transaction(afterDayIntention, { amount_cents: 70000 }));
  const payments = f.app.get(ShopPayments);
  payments.readyCursor = undefined;
  const realProcess = payments.process;
  t.mock.method(payments, "process", async function (transaction, ...rest) {
    if (transaction.order.id === String(thirdIntention)) throw new Error("mock processing failure");
    return realProcess.call(this, transaction, ...rest);
  });
  const stuckCredits = await credits();
  const paymentState = async (id) => (await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [id])).rows[0].payment_state;
  await payments.recover();
  assert.equal(await paymentState(third.body.orderId), "pending");
  await payments.recover();
  assert.equal(await paymentState(afterDay.body.orderId), "paid", "the next pass moved past the failing candidate");
  assert.equal(await credits(), stuckCredits + 1);
  payments.process.mock.restore();

  // A repeated authenticated observation is not appended again (a state may recur after another one).
  assert.deepEqual((await f.owner.query(`SELECT provider_transaction_id FROM (SELECT provider_transaction_id, facts_hash,
    lag(facts_hash) OVER (PARTITION BY attempt_id, provider_transaction_id ORDER BY verified_at, id) AS previous
    FROM payment_events WHERE verification_method='authenticated_inquiry') o WHERE facts_hash = previous`)).rows, []);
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
  const provider = mockPaymob(t);
  const { intentions, inquiries, inquiryReplies, transactionReplies } = provider;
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
  assert.deepEqual(paid.body, {
    orderId: gift.body.orderId, isGift: true, status: "paid", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: false,
  });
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
  const deliver = (obj, reply = obj) => {
    transactionReplies.set(String(obj.id), reply);
    return callback(obj);
  };
  const declinedVoid = transaction(giftIntention.id, {
    id: 2501, amount_cents: 9000, has_parent_transaction: true, is_standalone_payment: false,
    is_void: true, parent_transaction: giftIntention.id + 1000, success: true, error_occured: true,
  });
  assert.equal((await deliver(declinedVoid)).status, 204);
  assert.equal((await poll(gift.body.orderId)).body.status, "paid");

  const reversed = await f.call("POST", "/shop/orders", { quantity: 2, gift: { phone } });
  assert.equal(reversed.status, 201);
  const reversedIntention = intentions.at(-1).id;
  assert.equal((await deliver(transaction(reversedIntention, { amount_cents: 18000 }))).status, 204);
  const child = transaction(reversedIntention, {
    id: 2502, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: reversedIntention + 1000,
  });
  assert.equal((await deliver(child)).status, 204);
  const resolveCases = async (orderId) => {
    const { rows } = await f.owner.query("SELECT id FROM payment_reconciliation_cases WHERE order_id=$1 AND state='open'", [orderId]);
    for (const row of rows) {
      const auditId = randomUUID();
      await f.owner.query(`INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,reason)
        SELECT $1,id,'payment_case.review','payment_reconciliation_case',$2,$3,'Reviewed reversal' FROM staff_accounts`,
      [auditId, row.id, randomUUID()]);
      await f.owner.query("UPDATE payment_reconciliation_cases SET state='resolved', resolved_at=now(), resolution_audit_event_id=$1 WHERE id=$2", [auditId, row.id]);
    }
  };
  await resolveCases(reversed.body.orderId);
  assert.deepEqual((await poll(reversed.body.orderId)).body, {
    orderId: reversed.body.orderId, isGift: true, status: "paid", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: true,
  });

  // A child refund arriving before delayed sale success must block gift credit even after review is resolved.
  const preReversed = await f.call("POST", "/shop/orders", { quantity: 3, gift: { phone } });
  assert.equal(preReversed.status, 201);
  const preIntention = intentions.at(-1).id;
  const preSale = transaction(preIntention, { amount_cents: 27000 });
  assert.equal((await deliver({ ...preSale, pending: true })).status, 204);
  assert.equal((await deliver(transaction(preIntention, {
    id: 2509, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: preSale.id,
  }))).status, 204);
  assert.equal((await deliver(preSale)).status, 204);
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM payment_reconciliation_cases WHERE order_id=$1 AND case_type='payment_reversed_before_delivery'", [preReversed.body.orderId])).rows[0].n, 1);
  await resolveCases(preReversed.body.orderId);
  assert.deepEqual((await poll(preReversed.body.orderId)).body, {
    orderId: preReversed.body.orderId, isGift: true, status: "needs_review", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: true,
  });

  // A completed reversal callback that gets a stale pending inquiry must stay queued (503) and hold delivery, even after 2-minute escalation.
  const staleHold = await f.call("POST", "/shop/orders", { quantity: 4, gift: { phone } });
  assert.equal(staleHold.status, 201);
  const staleIntention = intentions.at(-1).id;
  const staleSale = transaction(staleIntention, { amount_cents: 36000 });
  const staleRefundCallback = { ...staleSale, is_refunded: true };
  transactionReplies.set(String(staleSale.id), { ...staleSale, pending: true });
  assert.equal((await callback(staleRefundCallback)).status, 503);
  transactionReplies.set(String(staleSale.id), staleSale);
  assert.equal((await callback(staleSale)).status, 503, "queued reversal holds gift settlement");
  await f.owner.query("ALTER TABLE payment_events DISABLE TRIGGER USER");
  try {
    await f.owner.query(`UPDATE payment_events SET received_at = received_at - interval '3 minutes' WHERE provider_order_reference = $1 AND state = 'queued'`, [String(staleIntention)]);
  } finally {
    await f.owner.query("ALTER TABLE payment_events ENABLE TRIGGER USER");
  }
  transactionReplies.set(String(staleSale.id), { ...staleSale, pending: true });
  // One exact lookup per pass: the refund callback, then the sale callback.
  await f.app.get(ShopPayments).recover();
  await f.app.get(ShopPayments).recover();
  assert.deepEqual((await f.owner.query(`SELECT verified_facts->>'reversalCandidate' AS reversal, state, last_error_code
    FROM payment_events WHERE provider_order_reference=$1 AND verification_method='hmac_callback' ORDER BY received_at, id`,
  [String(staleIntention)])).rows, [
    { reversal: "true", state: "needs_review", last_error_code: "payment_evidence_unresolved" },
    { reversal: "false", state: "needs_review", last_error_code: "payment_evidence_unresolved" },
  ]);
  await resolveCases(staleHold.body.orderId);
  transactionReplies.set(String(staleSale.id), staleSale);
  // Even after escalation, the unresolved reversal callback blocks settlement.
  assert.equal((await poll(staleHold.body.orderId)).body.giftDeliveryBlocked, true);

  // A pending refund holds an unbound paid gift; once Paymob reports it failed, delivery resumes.
  const refundable = await f.call("POST", "/shop/orders", { quantity: 5, gift: { phone } });
  assert.equal(refundable.status, 201);
  const refundableIntention = intentions.at(-1).id;
  assert.equal((await deliver(transaction(refundableIntention, { amount_cents: 45000 }))).status, 204);
  assert.equal((await poll(refundable.body.orderId)).body.giftDeliveryBlocked, false);
  const pendingChild = transaction(refundableIntention, {
    id: 2510, amount_cents: 45000, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: refundableIntention + 1000, pending: true,
  });
  assert.equal((await deliver(pendingChild)).status, 204);
  assert.equal((await poll(refundable.body.orderId)).body.giftDeliveryBlocked, true, "a pending refund holds delivery");
  assert.equal((await deliver({ ...pendingChild, pending: false, success: false })).status, 204);
  assert.equal((await poll(refundable.body.orderId)).body.giftDeliveryBlocked, false, "a failed refund releases the hold");

  // A reversal-shaped callback that arrives before the provider order is stored still holds settlement.
  provider.intentionTimeout = true;
  const early = await f.call("POST", "/shop/orders", { quantity: 6, gift: { phone } });
  provider.intentionTimeout = false;
  assert.equal(early.status, 201);
  const earlyIntention = intentions.at(-1);
  const earlySale = transaction(earlyIntention.id, { amount_cents: 54000 });
  assert.equal((await callback({ ...earlySale, is_refunded: true })).status, 503);
  inquiryReplies.set(earlyIntention.data.special_reference,
    { ...earlySale, order: { id: earlyIntention.id, merchant_order_id: earlyIntention.data.special_reference } });
  assert.deepEqual((await poll(early.body.orderId)).body, {
    orderId: early.body.orderId, isGift: true, status: "needs_review", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: true,
  });
  assert.equal((await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [early.body.orderId])).rows[0].payment_state, "pending");

  // A sale seen while a hold is active, whose evidence then escalated, still settles once the hold releases.
  const delayed = await f.call("POST", "/shop/orders", { quantity: 7, gift: { phone } });
  assert.equal(delayed.status, 201);
  const delayedIntention = intentions.at(-1).id;
  const delayedSale = transaction(delayedIntention, { amount_cents: 63000 });
  assert.equal((await deliver({ ...delayedSale, pending: true })).status, 204);
  const delayedRefund = transaction(delayedIntention, {
    id: 2511, amount_cents: 63000, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: delayedSale.id, pending: true,
  });
  assert.equal((await deliver(delayedRefund)).status, 204);
  inquiryReplies.set(String(delayedIntention), delayedSale);
  const pollFresh = async (orderId) => {
    await f.owner.query("UPDATE payment_attempts SET last_inquired_at=NULL WHERE order_id=$1", [orderId]);
    return poll(orderId);
  };
  assert.equal((await pollFresh(delayed.body.orderId)).body.giftDeliveryBlocked, true);
  const delayedState = async () => (await f.owner.query("SELECT payment_state FROM token_orders WHERE id=$1", [delayed.body.orderId])).rows[0].payment_state;
  assert.equal(await delayedState(), "pending");
  assert.equal((await f.owner.query(`UPDATE payment_events SET state='needs_review', last_error_code='payment_evidence_unresolved'
    WHERE verification_method='authenticated_inquiry' AND provider_transaction_id=$1 AND state='queued'`, [String(delayedSale.id)])).rowCount, 1);
  assert.equal((await deliver({ ...delayedRefund, pending: false, success: false })).status, 204);
  assert.deepEqual((await pollFresh(delayed.body.orderId)).body, {
    orderId: delayed.body.orderId, isGift: true, status: "paid", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: false,
  });
  assert.equal(await delayedState(), "paid");

  // Callbacks only: a refund child that arrives before its parent sale is recorded once Paymob redelivers.
  const childFirst = await f.call("POST", "/shop/orders", { quantity: 8, gift: { phone } });
  assert.equal(childFirst.status, 201);
  const childFirstIntention = intentions.at(-1).id;
  const childFirstSale = transaction(childFirstIntention, { amount_cents: 72000 });
  const earlyChild = transaction(childFirstIntention, {
    id: 2512, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: childFirstSale.id,
  });
  assert.equal((await deliver(earlyChild)).status, 503, "the child waits for its parent sale");
  assert.equal((await deliver(childFirstSale)).status, 503, "the sale is recorded but held by the unresolved child");
  assert.equal((await callback(earlyChild)).status, 204);
  assert.equal((await callback(childFirstSale)).status, 204);
  assert.equal((await f.owner.query(`SELECT count(*)::int AS n FROM payment_reconciliation_cases
    WHERE order_id=$1 AND case_type='payment_reversed_before_delivery'`, [childFirst.body.orderId])).rows[0].n, 1);
  assert.equal((await poll(childFirst.body.orderId)).body.giftDeliveryBlocked, true);

  // An authenticated child action of unknown kind holds an unbound paid gift.
  const unknownChild = await f.call("POST", "/shop/orders", { quantity: 9, gift: { phone } });
  assert.equal(unknownChild.status, 201);
  const unknownIntention = intentions.at(-1).id;
  assert.equal((await deliver(transaction(unknownIntention, { amount_cents: 81000 }))).status, 204);
  assert.equal((await poll(unknownChild.body.orderId)).body.giftDeliveryBlocked, false);
  assert.equal((await deliver(transaction(unknownIntention, {
    id: 2513, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
  }))).status, 204);
  assert.deepEqual((await poll(unknownChild.body.orderId)).body, {
    orderId: unknownChild.body.orderId, isGift: true, status: "needs_review", recipientPhone: phone, giftCredited: false, giftDeliveryBlocked: true,
  });

  // A refund child whose parent sale is unrecorded triggers one exact lookup of that parent.
  const parentLookup = await f.call("POST", "/shop/orders", { quantity: 10, gift: { phone } });
  assert.equal(parentLookup.status, 201);
  const parentIntention = intentions.at(-1).id;
  const lookedUpSale = transaction(parentIntention, { amount_cents: 90000 });
  transactionReplies.set(String(lookedUpSale.id), lookedUpSale);
  assert.equal((await deliver(transaction(parentIntention, {
    id: 2514, amount_cents: 500, has_parent_transaction: true, is_standalone_payment: false,
    is_refund: true, parent_transaction: lookedUpSale.id,
  }))).status, 204);
  assert.deepEqual((await f.owner.query(`SELECT provider_transaction_id, transaction_kind, outcome FROM payment_transactions
    WHERE order_id=$1 ORDER BY provider_transaction_id`, [parentLookup.body.orderId])).rows, [
    { provider_transaction_id: String(lookedUpSale.id), transaction_kind: "payment", outcome: "pending" },
    { provider_transaction_id: "2514", transaction_kind: "refund", outcome: "voided" },
  ]);
  assert.equal((await poll(parentLookup.body.orderId)).body.giftDeliveryBlocked, true);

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
  assert.equal(tokenBalance, 13, "the first gift, the refund-released gift and the delayed sale; held gifts wait");
  assert.deepEqual(await giftOrder(), { payment_state: "paid", beneficiary_account_id: accountId });
  assert.equal((await poll(gift.body.orderId)).body.giftCredited, true);
  assert.equal((await poll(reversed.body.orderId)).body.giftCredited, false);
  assert.equal((await poll(reversed.body.orderId)).body.giftDeliveryBlocked, true);
  assert.equal((await poll(preReversed.body.orderId)).body.giftCredited, false);
  assert.equal((await poll(staleHold.body.orderId)).body.giftCredited, false);
  // A fresh operation runs the claim path again rather than returning the first receipt.
  const repeated = await requestSignIn("accounts", signUp);
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.body.account, firstSignIn.body.account);
  assert.deepEqual(await credits(), [{ account_id: accountId, amount: 1 }]);
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM token_ledger_entries WHERE source_order_id = ANY($1::uuid[])",
    [[reversed, preReversed, staleHold, early, childFirst, unknownChild, parentLookup].map((o) => o.body.orderId)])).rows[0].n, 0);
  assert.deepEqual((await f.owner.query("SELECT account_id, amount FROM token_ledger_entries WHERE source_order_id=$1", [delayed.body.orderId])).rows,
    [{ account_id: accountId, amount: 7 }]);
  assert.deepEqual((await f.owner.query("SELECT account_id, amount FROM token_ledger_entries WHERE source_order_id=$1", [refundable.body.orderId])).rows,
    [{ account_id: accountId, amount: 5 }]);
});

test("Paymob receives the reviewed bundle amount after a pricing edit", { timeout: 120000 }, async (t) => {
  Object.assign(process.env, config);
  const { intentions } = mockPaymob(t);
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const bundles = (price_minor) => JSON.stringify([{ quantity: 7, price_minor, is_active: true, display_order: 0 }]);
  await f.owner.query("INSERT INTO shop_settings(gift_discount_bps, bundles) VALUES (1000, $1)", [bundles(48999)]);
  const quote = async () => {
    const response = await f.call("POST", "/shop/quote", { quantity: 7 });
    assert.equal(response.status, 200);
    return response.body;
  };
  const order = ({ pricingVersion, totalMinor }, operationId) => f.call("POST", "/shop/orders", {
    quantity: 7, expectedQuote: { pricingVersion, totalMinor },
  }, { operationId });
  const oldQuote = await quote();
  await f.owner.query("UPDATE shop_settings SET bundles=$1, pricing_version=2", [bundles(52999)]);
  const stale = await order(oldQuote, randomUUID());
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "SHOP_PRICE_CHANGED");
  assert.equal(intentions.length, 0);
  const fresh = await quote();
  const operationId = randomUUID();
  const accepted = await order(fresh, operationId);
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body.quote, fresh);
  assert.equal(intentions[0].data.amount, 52999);
  await f.owner.query("UPDATE shop_settings SET bundles=$1, pricing_version=3", [bundles(61999)]);
  assert.deepEqual((await order(fresh, operationId)).body, accepted.body);
  assert.equal(intentions.length, 1);
});
