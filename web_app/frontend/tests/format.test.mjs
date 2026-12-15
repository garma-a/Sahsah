import assert from "node:assert/strict";
import { test } from "node:test";
import { packsPhrase, secondsPhrase } from "../src/lib/format.ts";

test("counts seconds the way Egyptian Arabic does", () => {
  assert.deepEqual([1, 2, 3, 7, 10, 11, 20, 103].map(secondsPhrase), [
    "ثانية واحدة", "ثانيتين", "٣ ثواني", "٧ ثواني", "١٠ ثواني", "١١ ثانية", "٢٠ ثانية", "١٠٣ ثواني",
  ]);
});

test("counts packs the way Egyptian Arabic does", () => {
  assert.deepEqual([1, 2, 3, 10, 11].map(packsPhrase), ["باقة واحدة", "باقتين", "٣ باقات", "١٠ باقات", "١١ باقة"]);
});
