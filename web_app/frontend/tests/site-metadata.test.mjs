import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

test("public pages and crawler rules use the configured site origin", async (t) => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test/";
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      return nextResolve(specifier === "./site-metadata" ? "./site-metadata.ts" : specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const { default: sitemap } = await import("../src/app/sitemap.ts");
  const { default: robots } = await import("../src/app/robots.ts");
  const paths = ["/", "/tokens", "/join", "/contact", "/about", "/faq", "/privacy", "/terms"];
  assert.deepEqual(sitemap().map(({ url }) => url), paths.map((path) => `https://example.test${path}`));
  assert.deepEqual(robots(), {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/room", "/account", "/settings", "/preview", "/act", "/new", "/sign-in"],
    },
    sitemap: "https://example.test/sitemap.xml",
  });
});
