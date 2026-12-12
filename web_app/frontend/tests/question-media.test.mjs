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

test("an image-clues question shows its clue card as the one signed picture", () => {
  const clue = { ...position, kind: "image", role: "clue_card" };
  const image = { ...position, kind: "image", role: "question_image" };
  const clues = { phase: "question", audience: "viewer", question: { format: "IMAGE_CLUES", prompt: "ايه ده", image, clue } };
  assert.deepEqual(questionMedia(clues, false).refs, [clue]);
  assert.deepEqual(questionMedia({ ...clues, question: { ...clues.question, clue: undefined } }, false).refs, [image]);
});

test("ignores answer media until the question is revealed", () => {
  const image = { ...position, kind: "image", role: "answer_image" };
  const premature = { ...view, audience: "viewer", answer: { image, forwardAudio } };
  assert.deepEqual(questionMedia(premature, false).refs, []);
  assert.deepEqual(questionMedia({ ...premature, phase: "answer" }, false).refs, [image]);
  assert.deepEqual(questionMedia({ ...premature, audience: "host" }, true).refs, [audio]);
});
