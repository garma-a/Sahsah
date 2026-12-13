import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../dist/database/schema/index.js";
import * as queries from "../dist/gameplay/maintenance/queries.js";
import { promoPhoneKey } from "../dist/gameplay/shop/orders.js";
import { ShopPayments } from "../dist/gameplay/shop/payments.js";
import { setTimeout as delay } from "node:timers/promises";
import { gameplayFixture } from "./gameplay/fixture.mjs";

// These tests expect paid checkout to be unavailable; never reach a real Paymob account from a developer's env.
for (const key of Object.keys(process.env)) if (key.startsWith("PAYMOB_")) delete process.env[key];

test("personal shop quotes and once-only promo orders over HTTP", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 3, tokens: 1 });
  const key = process.env.SHOP_PROMO_PHONE_KEY;
  process.env.SHOP_PROMO_PHONE_KEY = randomBytes(32).toString("base64");
  t.after(() => {
    if (key === undefined) delete process.env.SHOP_PROMO_PHONE_KEY;
    else process.env.SHOP_PROMO_PHONE_KEY = key;
  });
  const promo = async (code, options = {}) => {
    const id = randomUUID();
    await f.owner.query(`INSERT INTO promotions
      (id, trigger, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at, maximum_redemptions, per_buyer_limit, is_active)
      VALUES ($1, $2, $3, $4, 2, now() + $5::interval, now() + $6::interval, $7, $8, $9)`,
    [id, code ? "code" : "automatic_free", code, options.bps ?? 10000, options.starts ?? "-1 day",
      options.ends ?? "1 day", options.max ?? null, options.perBuyer ?? 1, options.active ?? true]);
    return id;
  };
  const quote = (quantity, promoCode, options) => f.call("POST", "/shop/quote", { quantity, promoCode }, options);
  const order = (quantity, promoCode, options) => f.call("POST", "/shop/orders", { quantity, promoCode }, options);
  const expectProblem = (result, status, code) => {
    assert.equal(result.status, status, JSON.stringify(result.body));
    assert.equal(result.body.code, code);
  };
  const counts = async () => (await f.owner.query(`SELECT
    (SELECT count(*)::int FROM token_orders) AS orders,
    (SELECT count(*)::int FROM promo_usages WHERE state = 'consumed') AS uses,
    (SELECT count(*)::int FROM token_ledger_entries WHERE source_order_id IS NOT NULL) AS credits,
    (SELECT count(*)::int FROM payment_attempts) AS attempts`)).rows[0];
  const noOrders = { orders: 0, uses: 0, credits: 0, attempts: 0 };

  // Booted with no PAYMOB_* variables: no recovery timer, pricing says so, and positive totals are refused.
  assert.equal(f.app.get(ShopPayments).timer, undefined);
  const publicPricing = await f.call("GET", "/shop/pricing", undefined, { authorization: "" });
  assert.equal(publicPricing.status, 200);
  assert.equal(publicPricing.body.paymentAvailable, false);
  const automatic = await promo(null);
  const plain = await quote(2);
  assert.equal(plain.status, 200);
  assert.equal(plain.body.totalMinor, 20000, "automatic campaigns do not affect quotes");
  expectProblem(await order(2), 409, "PAYMENT_NOT_AVAILABLE");
  assert.equal((await f.owner.query("SELECT * FROM shop_settings")).rowCount, 0, "failed order leaves default settings untouched");
  expectProblem(await quote(2, "FREE", { authorization: "" }), 401, "UNAUTHENTICATED");
  expectProblem(await order(2, "FREE", { operationId: "invalid" }), 400, "INVALID_IDENTIFIER");
  expectProblem(await order(21, "FREE"), 400, "INVALID_INPUT");
  expectProblem(await f.call("POST", "/shop/orders", { quantity: 2, totalMinor: 0 }), 400, "INVALID_INPUT");

  await promo("PARTIAL", { bps: 5000 });
  assert.equal((await quote(2, "PARTIAL")).body.totalMinor, 10000);
  expectProblem(await order(2, "PARTIAL"), 409, "PAYMENT_NOT_AVAILABLE");
  await promo("EXPIRED", { starts: "-2 days", ends: "-1 day" });
  await promo("SCHEDULED", { starts: "1 day", ends: "2 days" });
  await promo("INACTIVE", { active: false });
  await promo("FREE", { perBuyer: 2 });
  for (const [quantity, code, status, problem] of [
    [2, "x", 400, "PROMO_CODE_INVALID"],
    [2, "MISSING", 404, "PROMO_CODE_NOT_FOUND"],
    [2, "EXPIRED", 410, "PROMO_CODE_EXPIRED"],
    [2, "SCHEDULED", 409, "PROMO_CODE_NOT_STARTED"],
    [2, "INACTIVE", 409, "PROMO_CODE_INACTIVE"],
    [3, "FREE", 409, "PROMO_CODE_WRONG_QUANTITY"],
  ]) {
    expectProblem(await quote(quantity, code), status, problem);
    expectProblem(await order(quantity, code), status, problem);
  }
  assert.equal((await quote(1, "FREE")).body.eligibleQuantity, 2);
  assert.deepEqual(await counts(), noOrders);

  await f.owner.query(`INSERT INTO shop_settings
    (id, base_unit_price_minor, pricing_version, gift_discount_bps, quantity_tiers)
    VALUES (1, 12000, 7, 1000, '[{"minimum_quantity":2,"discount_bps":1250,"is_active":true}]')`);
  const quoted = await quote(2, " free ");
  assert.equal(quoted.status, 200);
  assert.deepEqual(quoted.body, {
    quantity: 2, subtotalMinor: 24000, tierMinimumQuantity: 2, tierDiscountBps: 1250, tierReductionMinor: 3000,
    totalMinor: 0, currency: "EGP", pricingVersion: "7", unitPriceMinor: 12000,
    offerSubtotalMinor: 21000, promoDiscountBps: 10000, promoReductionMinor: 21000,
  });
  assert.deepEqual(await counts(), noOrders, "quoting does not create or hold anything");

  const operationId = randomUUID();
  const [accepted, duplicate] = await Promise.all([order(2, "FREE", { operationId }), order(2, " free ", { operationId })]);
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  assert.deepEqual(duplicate.body, accepted.body);
  assert.equal(duplicate.status, 201);
  assert.deepEqual(accepted.body.quote, quoted.body);
  assert.equal(accepted.body.paymentState, "not_required");
  assert.equal(accepted.body.operationId, operationId);
  assert.deepEqual(await counts(), { orders: 1, uses: 1, credits: 1, attempts: 0 });
  const [{ token_balance }] = (await f.owner.query("SELECT token_balance FROM accounts WHERE id = $1", [f.accounts[0]])).rows;
  assert.equal(token_balance, 3);

  await f.owner.query("UPDATE shop_settings SET base_unit_price_minor = 25000, pricing_version = 8 WHERE id = 1");
  await f.owner.query("UPDATE promotions SET is_active = false WHERE code = 'FREE'");
  const retry = await fetch(f.base + "/shop/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer a0", "Idempotency-Key": operationId },
    body: JSON.stringify({ quantity: 2, promoCode: "FREE" }),
  });
  assert.equal(retry.status, 201);
  assert.equal(retry.headers.get("idempotency-replayed"), "true");
  assert.equal(retry.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await retry.json(), accepted.body);
  expectProblem(await order(1, "FREE", { operationId }), 409, "OPERATION_CONFLICT");
  assert.deepEqual(await counts(), { orders: 1, uses: 1, credits: 1, attempts: 0 });

  await f.owner.query("UPDATE promotions SET is_active = true, per_buyer_limit = 1 WHERE code = 'FREE'");
  expectProblem(await order(2, "FREE"), 409, "PROMO_BUYER_LIMIT_REACHED");
  const phone = (await f.owner.query("SELECT phone_e164 FROM accounts WHERE id = $1", [f.accounts[0]])).rows[0].phone_e164;
  await f.owner.query("UPDATE accounts SET phone_e164 = '+201099900001' WHERE id = $1", [f.accounts[0]]);
  const recreated = randomUUID();
  await f.owner.query("INSERT INTO accounts(id, display_name, phone_e164, phone_verified_at) VALUES($1, 'Recreated', $2, now())", [recreated, phone]);
  const account = f.accounts.push(recreated) - 1;
  expectProblem(await quote(2, "FREE", { account }), 409, "PROMO_BUYER_LIMIT_REACHED");
  expectProblem(await order(2, "FREE", { account }), 409, "PROMO_BUYER_LIMIT_REACHED");
  assert.deepEqual(await counts(), { orders: 1, uses: 1, credits: 1, attempts: 0 });

  await promo("LAST", { max: 1 });
  const last = await Promise.all([order(2, "LAST", { account: 1 }), order(2, "LAST", { account: 2 })]);
  assert.deepEqual(last.map((r) => r.status).sort(), [201, 409]);
  expectProblem(last.find((r) => r.status === 409), 409, "PROMO_GLOBAL_LIMIT_REACHED");
  assert.deepEqual(await counts(), { orders: 2, uses: 2, credits: 2, attempts: 0 });

  await f.owner.query(`UPDATE shop_settings SET quantity_tiers =
    '[{"minimum_quantity":2,"discount_bps":10000,"is_active":true}]' WHERE id = 1`);
  assert.equal((await quote(2)).body.totalMinor, 0, "the active automatic campaign authorizes configured zero pricing");
  const newer = await promo(null, { starts: "-1 hour", max: 2 });
  const applied = async ({ body, status }) => {
    assert.equal(status, 201, JSON.stringify(body));
    return (await f.owner.query("SELECT applied_promotion_id FROM token_orders WHERE id=$1", [body.orderId])).rows[0].applied_promotion_id;
  };
  assert.equal(await applied(await order(2)), newer);
  assert.equal((await quote(2)).status, 200, "quote can fall back after the buyer exhausts the newer campaign");
  assert.equal(await applied(await order(2)), automatic);
  assert.equal(await applied(await order(2, undefined, { account: 1 })), newer);
  assert.equal(await applied(await order(2, undefined, { account: 2 })), automatic);
  await f.owner.query("UPDATE promotions SET is_active=false WHERE id=ANY($1::uuid[])", [[automatic, newer]]);
  const fallbackQuote = await quote(2);
  assert.equal(fallbackQuote.status, 200);
  // Unit price is 25000 since pricing version 8; the ineligible 100% tier is omitted, so the buyer pays list price.
  assert.equal(fallbackQuote.body.totalMinor, 50000, "ineligible 100% tier is omitted so ordinary paid pricing stays available");
  assert.equal(fallbackQuote.body.tierDiscountBps, 0);
  assert.equal(fallbackQuote.body.tierReductionMinor, 0);
  expectProblem(await order(2), 409, "PAYMENT_NOT_AVAILABLE");

  // 100% gift discount falls back to paid pricing once the automatic campaign is exhausted.
  const giftAuto = await promo(null, { perBuyer: 1 });
  await f.owner.query("UPDATE shop_settings SET gift_discount_bps = 10000, quantity_tiers = '[]'::jsonb WHERE id = 1");
  const giftRecipientPhone = "+201099900099";
  assert.equal((await f.call("POST", "/shop/quote", { quantity: 2, gift: { phone: giftRecipientPhone } })).body.totalMinor, 0);
  assert.equal((await f.call("POST", "/shop/orders", { quantity: 2, gift: { phone: giftRecipientPhone } })).status, 201);
  const nextGiftQuote = await f.call("POST", "/shop/quote", { quantity: 2, gift: { phone: giftRecipientPhone } });
  assert.equal(nextGiftQuote.status, 200);
  assert.equal(nextGiftQuote.body.totalMinor, 50000, "the exhausted 100% gift discount is omitted, not the purchase");
  assert.equal(nextGiftQuote.body.giftReductionMinor, undefined);
  expectProblem(await f.call("POST", "/shop/orders", { quantity: 2, gift: { phone: giftRecipientPhone } }), 409, "PAYMENT_NOT_AVAILABLE");
  await f.owner.query("UPDATE promotions SET is_active=false WHERE id=$1", [giftAuto]);
  await f.owner.query(`UPDATE shop_settings SET gift_discount_bps = 1000, quantity_tiers =
    '[{"minimum_quantity":2,"discount_bps":10000,"is_active":true}]' WHERE id = 1`);

  const expiring = await promo(null, { ends: "3 seconds" });
  const locker = await f.pg.connect("sahsah_owner", "sahsah_gameplay_races");
  await locker.query("BEGIN");
  await locker.query("SELECT id FROM promotions WHERE id=$1 FOR NO KEY UPDATE", [expiring]);
  const duringWindow = order(2);
  try {
    const deadline = performance.now() + 2000;
    let blocked = false;
    while (!blocked && performance.now() < deadline) {
      const result = await f.owner.query(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
        WHERE $1 = ANY(pg_blocking_pids(pid))) AS blocked`, [locker.processID]);
      blocked = result.rows[0].blocked;
      if (!blocked) await delay(20);
    }
    assert.ok(blocked, "checkout reached the campaign lock before expiry");
    await locker.query(`SELECT pg_sleep(GREATEST(0, EXTRACT(epoch FROM ends_at - clock_timestamp())))
      FROM promotions WHERE id=$1`, [expiring]);
  } finally {
    await locker.query("ROLLBACK");
    await locker.end();
  }
  expectProblem(await duringWindow, 409, "PAYMENT_NOT_AVAILABLE");
  // The free gift to an unregistered phone waits unbound for its recipient's first verified sign-in.
  assert.deepEqual(await counts(), { orders: 7, uses: 7, credits: 6, attempts: 0 });
  assert.equal((await f.owner.query(`SELECT count(*)::int AS n FROM token_orders o WHERE o.recipient_phone_e164=$1
    AND o.beneficiary_account_id IS NULL AND NOT EXISTS (SELECT 1 FROM token_ledger_entries l WHERE l.source_order_id=o.id)`,
  [giftRecipientPhone])).rows[0].n, 1);
});

test("first zero-cost order snapshots persisted default pricing", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const key = process.env.SHOP_PROMO_PHONE_KEY;
  process.env.SHOP_PROMO_PHONE_KEY = randomBytes(32).toString("base64");
  t.after(() => {
    if (key === undefined) delete process.env.SHOP_PROMO_PHONE_KEY;
    else process.env.SHOP_PROMO_PHONE_KEY = key;
  });
  await f.owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at)
    VALUES ($1, 'DEFAULT', 10000, 1, now() - interval '1 day', now() + interval '1 day')`, [randomUUID()]);
  const result = await f.call("POST", "/shop/orders", { quantity: 1, promoCode: "DEFAULT" });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(result.body.quote.pricingVersion, "1");
  assert.equal(result.body.quote.unitPriceMinor, 10000);
  assert.equal((await f.owner.query("SELECT pricing_version FROM shop_settings WHERE id = 1")).rows[0].pricing_version, "1");
});

test("ended campaigns lose their phone markers in bounded batches and keep their history", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 3, tokens: 1 });
  const key = process.env.SHOP_PROMO_PHONE_KEY;
  process.env.SHOP_PROMO_PHONE_KEY = randomBytes(32).toString("base64");
  t.after(() => {
    if (key === undefined) delete process.env.SHOP_PROMO_PHONE_KEY;
    else process.env.SHOP_PROMO_PHONE_KEY = key;
  });
  const promotion = async (code, ends) => {
    const id = randomUUID();
    await f.owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at, per_buyer_limit)
      VALUES ($1, $2, 10000, 1, now() - interval '3 days', now() + $3::interval, 1)`, [id, code, ends]);
    return id;
  };
  const ended = await promotion("ENDED", "1 day");
  const live = await promotion("LIVE", "1 day");
  for (const [account, code] of [[0, "ENDED"], [1, "ENDED"], [2, "LIVE"]]) {
    const result = await f.call("POST", "/shop/orders", { quantity: 1, promoCode: code }, { account });
    assert.equal(result.status, 201, JSON.stringify(result.body));
  }
  const markers = async (id) => (await f.owner.query(
    `SELECT count(*) FILTER (WHERE buyer_phone_fingerprint IS NOT NULL)::int AS held,
            count(*) FILTER (WHERE phone_fingerprint_cleared_at IS NOT NULL)::int AS cleared, count(*)::int AS total
       FROM promo_usages WHERE promotion_id = $1`, [id])).rows[0];
  const client = await f.pg.connect("sahsah_app", "sahsah_gameplay_races");
  t.after(() => client.end());
  const db = drizzle(client, { schema });
  const clear = () => db.transaction(queries.clearEndedPromoPhones);

  assert.equal(await clear(), 0, "a running campaign keeps its markers");
  assert.deepEqual(await markers(ended), { held: 2, cleared: 0, total: 2 });

  await f.owner.query("UPDATE promotions SET starts_at = now() - interval '3 days', ends_at = now() - interval '1 second' WHERE id = $1", [ended]);
  assert.equal(await clear(), 2);
  assert.deepEqual(await markers(ended), { held: 0, cleared: 2, total: 2 }, "usage rows stay, only the marker goes");
  assert.deepEqual(await markers(live), { held: 1, cleared: 0, total: 1 });
  assert.equal(await clear(), 0, "nothing is cleared twice");
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM token_orders WHERE applied_promotion_id = $1", [ended])).rows[0].n, 2);
  const reopen = await f.owner.query("UPDATE promotions SET ends_at = now() + interval '1 day' WHERE id = $1", [ended]).then(() => "reopened", (error) => error.code);
  assert.equal(reopen, "23514", "a campaign cannot reopen after its markers were cleared");
});

test("redemption needs the phone key, one buyer limit holds across keys, and wrong codes are limited", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 2, tokens: 1 });
  const saved = process.env.SHOP_PROMO_PHONE_KEY;
  delete process.env.SHOP_PROMO_PHONE_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.SHOP_PROMO_PHONE_KEY;
    else process.env.SHOP_PROMO_PHONE_KEY = saved;
  });
  const promo = async (code, perBuyer) => f.owner.query(`INSERT INTO promotions
    (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at, per_buyer_limit)
    VALUES ($1, $2, 10000, 1, now() - interval '1 day', now() + interval '1 day', $3)`, [randomUUID(), code, perBuyer]);
  const order = (code, options) => f.call("POST", "/shop/orders", { quantity: 1, promoCode: code }, options);
  const orders = async () => (await f.owner.query("SELECT count(*)::int AS n FROM token_orders")).rows[0].n;
  await promo("ONCE", 1);
  await f.owner.query(`INSERT INTO promotions (id, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at)
    VALUES ($1, 'HALF', 5000, 1, now() - interval '1 day', now() + interval '1 day')`, [randomUUID()]);

  const key = randomBytes(32).toString("base64");
  assert.equal(promoPhoneKey({}), undefined);
  assert.equal(promoPhoneKey({ SHOP_PROMO_PHONE_KEY: "   " }), undefined);
  assert.equal(promoPhoneKey({ SHOP_PROMO_PHONE_KEY: key.slice(0, 20) }), undefined);
  assert.equal(promoPhoneKey({ SHOP_PROMO_PHONE_KEY: randomBytes(16).toString("base64") }), undefined);
  assert.equal(promoPhoneKey({ SHOP_PROMO_PHONE_KEY: ` ${key}\n` })?.toString("base64"), key, "stray whitespace is trimmed");

  const partialMissingPaymob = await order("HALF");
  assert.equal(partialMissingPaymob.status, 409, JSON.stringify(partialMissingPaymob.body));
  assert.equal(partialMissingPaymob.body.code, "PAYMENT_NOT_AVAILABLE");

  const missing = await order("ONCE");
  assert.equal(missing.status, 503, JSON.stringify(missing.body));
  assert.equal(missing.body.code, "SHOP_PROMO_UNAVAILABLE");
  const quoted = await f.call("POST", "/shop/quote", { quantity: 1, promoCode: "ONCE" });
  assert.equal(quoted.body.code, "SHOP_PROMO_UNAVAILABLE");
  assert.equal(await orders(), 0, "a refused order writes nothing");

  process.env.SHOP_PROMO_PHONE_KEY = ` ${key} `;
  const racing = await Promise.all([order("ONCE"), order("ONCE")]);
  assert.deepEqual(racing.map((r) => r.status).sort(), [201, 409], JSON.stringify(racing.map((r) => r.body)));
  assert.equal(racing.find((r) => r.status === 409).body.code, "PROMO_BUYER_LIMIT_REACHED");
  assert.equal(await orders(), 1);
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM token_ledger_entries WHERE source_order_id IS NOT NULL")).rows[0].n, 1);

  const guess = (code, options) => fetch(f.base + "/shop/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer a${options?.account ?? 0}`, "Idempotency-Key": randomUUID() },
    body: JSON.stringify({ quantity: 1, ...(code ? { promoCode: code } : {}) }),
  });
  for (let i = 0; i < 10; i++) {
    const miss = await guess(`GUESS${i}`);
    assert.equal(miss.status, 404);
    await miss.arrayBuffer();
  }
  const limited = await guess("GUESS11");
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) >= 1);
  assert.equal((await limited.json()).code, "PROMO_CODE_ATTEMPTS_LIMITED");
  assert.equal((await guess("ONCE")).status, 429, "a correct code is refused too until the window passes");
  const plain = await guess(undefined);
  assert.equal(plain.status, 200, "requests without a code are not limited");
  await plain.arrayBuffer();
  const other = await guess("GUESS0", { account: 1 });
  assert.equal(other.status, 404, "another account has its own allowance");
  await other.arrayBuffer();
});

test("bundle checkout freezes the quoted subtotal and keeps promotions when a bundle is removed", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 2, tokens: 1 });
  const key = process.env.SHOP_PROMO_PHONE_KEY;
  process.env.SHOP_PROMO_PHONE_KEY = randomBytes(32).toString("base64");
  t.after(() => {
    if (key === undefined) delete process.env.SHOP_PROMO_PHONE_KEY;
    else process.env.SHOP_PROMO_PHONE_KEY = key;
  });
  const { rows: [recipient] } = await f.owner.query("SELECT phone_e164 FROM accounts WHERE id=$1", [f.accounts[1]]);
  const promoId = randomUUID();
  await f.owner.query(`INSERT INTO promotions
    (id, trigger, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at, per_buyer_limit)
    VALUES ($1, 'code', 'GIFT50', 5000, 7, now()-interval '1 day', now()+interval '1 day', 1),
           ($2, 'code', 'GIFT10', 1000, 7, now()-interval '1 day', now()+interval '1 day', 1),
           ($3, 'code', 'GIFT100', 10000, 7, now()-interval '1 day', now()+interval '1 day', 1)`,
  [randomUUID(), randomUUID(), promoId]);
  await f.owner.query(`INSERT INTO shop_settings(id, base_unit_price_minor, gift_discount_bps, pricing_version, quantity_tiers, bundles)
    VALUES (1, 10000, 1000, 7, '[{"minimum_quantity":5,"discount_bps":1500,"is_active":true}]', $1)`,
  [JSON.stringify([{ quantity: 7, price_minor: 49999, is_active: true, display_order: 0 }])]);

  const gift = { phone: recipient.phone_e164 };
  const quote = (body) => f.call("POST", "/shop/quote", { quantity: 7, gift, ...body });
  const giftQuote = await quote({});
  assert.equal(giftQuote.status, 200, JSON.stringify(giftQuote.body));
  assert.equal(giftQuote.body.offerSubtotalMinor, 49999);
  assert.equal(giftQuote.body.tierDiscountBps, 0);
  assert.equal(giftQuote.body.giftReductionMinor, 5000);
  assert.equal(giftQuote.body.totalMinor, 44999);
  assert.deepEqual((await quote({ promoCode: "GIFT10" })).body, giftQuote.body, "gift wins on a tie");
  const promoQuote = await quote({ promoCode: "GIFT50" });
  assert.equal(promoQuote.body.promoReductionMinor, 25000);
  assert.equal(promoQuote.body.giftReductionMinor, undefined);
  assert.equal(promoQuote.body.totalMinor, 24999);
  assert.equal((await quote({ quantity: 2, promoCode: "GIFT50" })).body.eligibleQuantity, 7);

  const body = { quantity: 7, gift, promoCode: "GIFT100" };
  const before = await quote(body);
  const expectedQuote = ({ body: { pricingVersion, totalMinor } }) => ({ pricingVersion, totalMinor });
  await f.owner.query(`UPDATE shop_settings SET pricing_version = 8, bundles = '[{"quantity":7,"price_minor":48999,"is_active":true,"display_order":0}]'`);
  const stale = await f.call("POST", "/shop/orders", { ...body, expectedQuote: expectedQuote(before) });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "SHOP_PRICE_CHANGED");
  assert.equal((await f.owner.query("SELECT 1 FROM token_orders")).rowCount, 0);

  const fresh = await quote(body);
  const wrongTotal = await f.call("POST", "/shop/orders", { ...body, expectedQuote: { ...expectedQuote(fresh), totalMinor: 1 } });
  assert.equal(wrongTotal.body.code, "SHOP_PRICE_CHANGED");
  const operationId = randomUUID();
  const request = { ...body, expectedQuote: expectedQuote(fresh) };
  const accepted = await f.call("POST", "/shop/orders", request, { operationId });
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body.quote, fresh.body);
  assert.equal(accepted.body.quote.offerSubtotalMinor, 48999);
  const { rows: [stored] } = await f.owner.query(`SELECT pricing_version, uses_bundle_price, list_subtotal_minor, quantity_discount_minor,
    offer_subtotal_minor, additional_discount_minor, total_minor, applied_promotion_id FROM token_orders WHERE id=$1`,
  [accepted.body.orderId]);
  assert.deepEqual(stored, {
    pricing_version: "8", uses_bundle_price: true, list_subtotal_minor: "48999", quantity_discount_minor: "0", offer_subtotal_minor: "48999",
    additional_discount_minor: "48999", total_minor: "0", applied_promotion_id: promoId,
  });

  await f.owner.query(`UPDATE shop_settings SET pricing_version = 9, bundles = '[{"quantity":1,"price_minor":9000,"is_active":true,"display_order":0}]'`);
  const removed = await quote({ promoCode: "GIFT50" });
  assert.equal(removed.body.offerSubtotalMinor, 59500);
  assert.equal(removed.body.promoReductionMinor, 29750);
  assert.deepEqual((await f.call("POST", "/shop/orders", request, { operationId })).body, accepted.body);
});
