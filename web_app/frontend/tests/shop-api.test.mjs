import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

test("a promo quote sends no order or idempotency key", async (t) => {
  const source = new URL("../src/", import.meta.url);
  const api = new URL("lib/api/", source);
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("@/")) specifier = new URL(`${specifier.slice(2)}.ts`, source).href;
      if (context.parentURL?.startsWith(api.href) && specifier.startsWith("./")) specifier += ".ts";
      return nextResolve(specifier, context);
    },
  });
  t.after(() => hooks.deregister());

  const { getShopQuote, placeShopOrder, getShopOrder } = await import("../src/lib/api/endpoints.ts");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({
      path: url.pathname,
      method: options.method,
      key: options.headers.get("Idempotency-Key"),
      auth: options.headers.get("Authorization"),
      body: options.body === undefined ? undefined : JSON.parse(options.body),
    });
    return Response.json({});
  });
  const link = new URL("https://sahsah.invalid/tokens?code=FREELOCAL");
  const body = { quantity: 2, promoCode: link.searchParams.get("code") };
  const auth = { kind: "account", credential: "local-buyer" };
  await getShopQuote(auth, body);
  assert.deepEqual(requests, [{
    path: "/api/v1/shop/quote", method: "POST", key: null, auth: "Bearer local-buyer", body,
  }]);
  const key = "fdd1dbc8-109a-4b56-8bf8-3d8394665745";
  await placeShopOrder(auth, key, body);
  assert.deepEqual(requests[1], {
    path: "/api/v1/shop/orders", method: "POST", key, auth: "Bearer local-buyer", body,
  });
  // «ابدأ طلب جديد» names the open order it leaves payable, under the new intent's own key.
  const { shopOrderRequest } = await import("../src/lib/api/endpoints.ts");
  const replaced = "0b8f8c51-50c5-4a43-9d37-3c1e5f0f6a10";
  assert.deepEqual(shopOrderRequest({ quantity: 2, promoCode: "", gift: { phone: "+201000000001" }, replacesPendingOrderId: replaced }),
    { quantity: 2, gift: { phone: "+201000000001" }, replacesPendingOrderId: replaced });
  assert.deepEqual(shopOrderRequest({ quantity: 2, promoCode: "FREELOCAL" }), body, "an ordinary order sends no replacement");
  const expectedQuote = { pricingVersion: "8", totalMinor: 48999 };
  assert.deepEqual(shopOrderRequest({ quantity: 7, promoCode: "", expectedQuote }), { quantity: 7, expectedQuote });
  const newKey = "5c1b9b8e-8f0e-4b7a-9d3c-2a6f1e4d7b20";
  await placeShopOrder(auth, newKey, shopOrderRequest({ quantity: 1, promoCode: "", replacesPendingOrderId: replaced }));
  assert.deepEqual(requests.pop(), {
    path: "/api/v1/shop/orders", method: "POST", key: newKey, auth: "Bearer local-buyer", body: { quantity: 1, replacesPendingOrderId: replaced },
  });
  await getShopOrder(auth, key);
  assert.deepEqual(requests[2], {
    path: `/api/v1/shop/orders/${key}`, method: "GET", key: null, auth: "Bearer local-buyer", body: undefined,
  });
});

test("unsettled shop orders are kept per buyer and bounded", async (t) => {
  const source = new URL("../src/", import.meta.url);
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("@/")) specifier = new URL(`${specifier.slice(2)}.ts`, source).href;
      return nextResolve(specifier, context);
    },
  });
  t.after(() => hooks.deregister());

  const items = new Map();
  globalThis.localStorage = {
    getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key),
  };
  t.after(() => delete globalThis.localStorage);
  const { createIdentityStore, dropRejectedAccount } = await import("../src/stores/identity-store.ts");
  const store = createIdentityStore();
  const order = (accountId) => ({
    accountId, operationId: `${accountId}-key`, quantity: 7, promoCode: "FREE",
    expectedQuote: { pricingVersion: "4", totalMinor: 0 },
  });
  store.getState().setPendingShopOrder("a", order("a"));
  store.getState().setPendingShopOrder("b", order("b"));
  assert.deepEqual(Object.keys(store.getState().pendingShopOrders), ["a", "b"], "a second buyer keeps the first one's key");
  store.getState().setPendingShopOrder("a", null);
  assert.deepEqual(Object.keys(store.getState().pendingShopOrders), ["b"]);
  for (const id of ["c", "d", "e", "f", "g"]) store.getState().setPendingShopOrder(id, order(id));
  assert.deepEqual(Object.keys(store.getState().pendingShopOrders), ["c", "d", "e", "f", "g"], "the oldest is dropped past the cap");

  store.setState({ account: { accountId: "c", displayName: "Buyer", avatarKey: "camel", tokenBalance: 1 } });
  dropRejectedAccount(store, "other");
  assert.equal(store.getState().account?.accountId, "c");
  dropRejectedAccount(store, "c");
  assert.equal(store.getState().account, null);
  assert.deepEqual(store.getState().pendingShopOrders.c, order("c"), "dropping the rejected session preserves pending shop orders");
});
