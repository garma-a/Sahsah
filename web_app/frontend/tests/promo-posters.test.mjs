import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

test("the promo posters endpoint uses the site language on an anonymous read and preserves an empty list", async (t) => {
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
  const { LANGUAGE } = await import("../src/lib/api/client.ts");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.pathname.endsWith("/v1/promo-posters"));
    assert.deepEqual([...url.searchParams], [["language", LANGUAGE]]);
    assert.equal(options.method, "GET");
    assert.equal(options.headers.get("Authorization"), null);
    return Response.json({ items: [] });
  });
  assert.deepEqual(await listPromoPosters(), { items: [] });
});

test("posters that ended by the client clock are dropped when the list cannot be refreshed", async () => {
  const { stillRunning } = await import("../src/lib/promo-posters.ts");
  const poster = (id, endsAt) => ({ id, imageUrl: "https://media.example.test/a.png", title: id, body: id, ...(endsAt ? { endsAt } : {}) });
  const now = Date.parse("2026-12-10T10:00:00.000Z");
  const list = [poster("open"), poster("ended", "2026-12-10T09:59:59.000Z"), poster("boundary", "2026-12-10T10:00:00.000Z"), poster("later", "2026-12-10T10:00:01.000Z")];
  assert.deepEqual(stillRunning(list, now).map(({ id }) => id), ["open", "later"]);
  assert.deepEqual(stillRunning([list[1]], now), []);
});
