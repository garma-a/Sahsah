import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

test("Create and Start send the repeat consent header only when advertised", async (t) => {
  // Resolve the frontend's TypeScript imports the same way as the app build.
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
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });

  const { createRoom, getSiteSettings, startGame } = await import("../src/lib/api/endpoints.ts");
  let settings = { identityMode: "phone" };
  const headers = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.pathname.endsWith("/site")) return Response.json(settings);
    headers.push(options.headers.get("X-Sahsah-Repeat-Consent"));
    return Response.json({});
  });

  async function checkMutations(expected) {
    const auth = { kind: "host", credential: "test", controlSecret: "test", generation: "1" };
    await createRoom(auth, "create", {
      teamOneName: "One", teamTwoName: "Two", hostTeamNumber: null, selections: [], proposedControlSecret: "test",
    });
    await startGame("room", auth, "start", { expectedRoomVersion: "1", expectedReadyGeneration: 1 });
    assert.deepEqual(headers.splice(0), [expected, expected]);
  }

  await checkMutations(null);
  await getSiteSettings();
  await checkMutations(null);
  settings = { ...settings, repeatConsent: true };
  await getSiteSettings();
  await checkMutations("1");
  settings = { ...settings, repeatConsent: false };
  await getSiteSettings();
  await checkMutations(null);
});
