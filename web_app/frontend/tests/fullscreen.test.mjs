import assert from "node:assert/strict";
import { test } from "node:test";
import { supportsPageFullscreen } from "../src/lib/fullscreen.ts";

const exitFullscreen = async () => {};
const requestFullscreen = async () => {};

test("page fullscreen requires browser permission and both methods", () => {
  const supported = { fullscreenEnabled: true, exitFullscreen, documentElement: { requestFullscreen } };
  assert.equal(supportsPageFullscreen(supported), true);
  assert.equal(supportsPageFullscreen({ ...supported, fullscreenEnabled: false }), false);
  assert.equal(supportsPageFullscreen({ ...supported, documentElement: {} }), false);
  assert.equal(supportsPageFullscreen({ ...supported, exitFullscreen: undefined }), false);
});
