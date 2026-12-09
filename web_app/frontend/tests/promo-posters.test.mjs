import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

test("the promo posters endpoint uses an anonymous read and preserves an empty list", async (t) => {
  const api = new URL("../src/lib/api/", import.meta.url);
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("@/")) specifier = new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href;
      if (context.parentURL?.startsWith(api.href) && specifier.startsWith("./")) specifier += ".ts";
      return nextResolve(specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const { listPromoPosters } = await import("../src/lib/api/endpoints.ts");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.pathname.endsWith("/v1/promo-posters"));
    assert.equal(url.search, "");
    assert.equal(options.method, "GET");
    assert.equal(options.headers.get("Authorization"), null);
    return Response.json({ items: [] });
  });
  assert.deepEqual(await listPromoPosters(), { items: [] });
});
