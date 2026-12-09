import assert from "node:assert/strict";
import { test } from "node:test";
import { enterPageFullscreen, exitPageFullscreen, pageFullscreenState, supportsPageFullscreen } from "../src/lib/fullscreen.ts";

const exitFullscreen = async () => {};
const requestFullscreen = async () => {};

test("page fullscreen requires browser permission and both methods", () => {
  const supported = { fullscreenEnabled: true, exitFullscreen, documentElement: { requestFullscreen } };
  assert.equal(supportsPageFullscreen(supported), true);
  assert.equal(supportsPageFullscreen({ ...supported, fullscreenEnabled: false }), false);
  assert.equal(supportsPageFullscreen({ ...supported, documentElement: {} }), false);
  assert.equal(supportsPageFullscreen({ ...supported, exitFullscreen: undefined }), false);
});

test("the exit state takes precedence over device and entry support", async () => {
  const doc = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: { requestFullscreen },
    async exitFullscreen() { this.fullscreenElement = null; },
  };
  assert.equal(pageFullscreenState(doc, true), "phone");
  assert.equal(pageFullscreenState(doc, false), "available");

  doc.fullscreenElement = doc.documentElement;
  doc.fullscreenEnabled = false;
  assert.equal(pageFullscreenState(doc, true), "fullscreen");
  assert.equal(pageFullscreenState(doc, false), "fullscreen");

  await exitPageFullscreen(doc);
  assert.equal(pageFullscreenState(doc, false), "unavailable");
});

test("room cleanup exits even if fullscreen entry is still pending", async () => {
  const entered = Promise.withResolvers();
  const doc = {
    fullscreenElement: null,
    documentElement: {
      async requestFullscreen() {
        await entered.promise;
        doc.fullscreenElement = this;
      },
    },
    async exitFullscreen() { this.fullscreenElement = null; },
  };

  const entry = enterPageFullscreen(doc);
  const cleanup = exitPageFullscreen(doc);
  entered.resolve();
  await Promise.all([entry, cleanup]);
  assert.equal(doc.fullscreenElement, null);
});
