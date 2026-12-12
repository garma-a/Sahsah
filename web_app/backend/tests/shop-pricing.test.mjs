import assert from "node:assert/strict";
import { test } from "node:test";
import { quote, reductionOf, tierFor } from "../dist/gameplay/shop/pricing.js";
import { gameplayFixture } from "./gameplay/fixture.mjs";

// Never reach a real Paymob account from a developer's env; paid checkout is reported unavailable here.
for (const key of Object.keys(process.env)) if (key.startsWith("PAYMOB_")) delete process.env[key];

const TIERS = [
  { minimum_quantity: 2, discount_bps: 500, is_active: true },
  { minimum_quantity: 5, discount_bps: 1500, is_active: true },
  { minimum_quantity: 10, discount_bps: 3000, is_active: false },
];

test("pricing: the highest active tier at or below the quantity applies, in exact minor units", () => {
  assert.equal(tierFor(TIERS, 1), undefined);
  assert.equal(tierFor(TIERS, 4).minimum_quantity, 2);
  assert.equal(tierFor(TIERS, 12).minimum_quantity, 5, "an inactive tier never applies");
  assert.deepEqual(quote(10000n, TIERS, 1), { quantity: 1, subtotalMinor: 10000n, tierMinimumQuantity: null, tierDiscountBps: 0, tierReductionMinor: 0n, totalMinor: 10000n });
  assert.equal(quote(10000n, TIERS, 2).totalMinor, 19000n);
  assert.equal(quote(10000n, TIERS, 5).totalMinor, 42500n);
  // Reductions round half up to whole piastres; 100% is allowed and never goes negative.
  assert.equal(reductionOf(333n, 1500), 50n);
  assert.equal(reductionOf(3n, 5000), 2n);
  assert.equal(quote(999n, [{ minimum_quantity: 1, discount_bps: 10000, is_active: true }], 3).totalMinor, 0n);
  for (const bad of [0, 21, 1.5]) assert.throws(() => quote(10000n, [], bad), RangeError);
});

const get = async (base, path) => {
  const response = await fetch(base + path);
  return { status: response.status, headers: response.headers, body: await response.json() };
};

test("GET /shop/pricing: staff pricing, malformed rows dropped, public cache", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  await f.owner.query("INSERT INTO shop_settings(id,base_unit_price_minor,gift_discount_bps,pricing_version,quantity_tiers,bundles) VALUES(1,12000,1000,7,$1,$2)", [
    JSON.stringify([...TIERS, { minimum_quantity: "3", discount_bps: 9000, is_active: true }]),
    JSON.stringify([
      { quantity: 1, is_active: true, display_order: 2 },
      { quantity: 2, is_active: false, display_order: 0 },
      { quantity: 5, is_active: true, display_order: 1 },
    ]),
  ]);
  const pricing = await get(f.base, "/shop/pricing");
  assert.equal(pricing.status, 200);
  assert.match(pricing.headers.get("cache-control"), /public, max-age=30/);
  const { quotes, ...rest } = pricing.body;
  assert.deepEqual(rest, { currency: "EGP", pricingVersion: "7", unitPriceMinor: 12000, minQuantity: 1, maxQuantity: 20, bundleQuantities: [5, 1], paymentAvailable: false });
  assert.deepEqual(quotes.map((q) => q.quantity), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(quotes[2], { quantity: 3, subtotalMinor: 36000, tierMinimumQuantity: 2, tierDiscountBps: 500, tierReductionMinor: 1800, totalMinor: 34200 }, "the malformed 3+ tier is ignored");
  assert.equal(quotes[0].tierMinimumQuantity, undefined);
  assert.equal(quotes[19].totalMinor, 204000, "20 × 120 EGP − 15%");
  assert.equal((await fetch(f.base + "/shop/pricing?x=1", { method: "POST" })).status, 404);
});

test("GET /shop/pricing: the accepted defaults before staff save pricing", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const { body } = await get(f.base, "/shop/pricing");
  assert.equal(body.pricingVersion, "0");
  assert.equal(body.unitPriceMinor, 10000);
  assert.deepEqual(body.bundleQuantities, [1, 2, 5]);
  assert.equal(body.quotes[4].totalMinor, 50000);
});
