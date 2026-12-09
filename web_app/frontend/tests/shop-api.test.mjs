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

  const { getShopQuote, placeShopOrder } = await import("../src/lib/api/endpoints.ts");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({
      path: url.pathname,
      method: options.method,
      key: options.headers.get("Idempotency-Key"),
      auth: options.headers.get("Authorization"),
      body: JSON.parse(options.body),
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
});
