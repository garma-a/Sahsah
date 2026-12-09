import assert from "node:assert/strict";
import { test } from "node:test";
import { questionMedia } from "../src/lib/question-media.ts";

const position = { boardPosition: 1, questionPosition: 2, variantNumber: 0 };
const audio = { ...position, kind: "audio", role: "question_audio" };
const forwardAudio = { ...position, kind: "audio", role: "answer_audio" };
const view = {
  phase: "question",
  audience: "host",
  question: { format: "AUDIO_REVERSE", prompt: "خمن الأغنية", durationMs: 2000, audio },
};

test("requests only the active clip for the controlling device with a host projection", () => {
  assert.deepEqual(questionMedia(view, true).refs, [audio]);
  assert.deepEqual(questionMedia(view, false).refs, []);
  assert.deepEqual(questionMedia({ ...view, audience: "viewer" }, true).refs, []);
  assert.deepEqual(questionMedia({ ...view, phase: "answer", answer: { forwardAudio } }, true).refs, [forwardAudio]);
});
