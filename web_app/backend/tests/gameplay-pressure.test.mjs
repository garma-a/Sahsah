import assert from "node:assert/strict";
import { test } from "node:test";
import { gameplayPressure } from "../dist/gameplay/platform/integrations.js";

const metrics = { loop: { percentile: () => 0, reset() {} } };
const scheduler = { saturation: () => 0.25 };

test("signed-in mode without a database exporter measures pressure in the API", async () => {
  const pressure = gameplayPressure({}, metrics, scheduler, false);
  assert.equal(typeof pressure, "function");
  const sample = await pressure();
  assert.equal(sample.database, 0);
  assert.equal(sample.application, 0.25);
  assert.ok(Number.isFinite(sample.api) && sample.api >= 0);
});

test("a configured database exporter is still validated and used", () => {
  assert.throws(
    () => gameplayPressure({ GAMEPLAY_DB_PRESSURE_URL: "http://db.internal/metrics" }, metrics, scheduler, false),
    (error) => error.code === "INVALID_PRESSURE_SOURCE",
  );
  const pressure = gameplayPressure(
    { GAMEPLAY_DB_PRESSURE_URL: "https://db.example/metrics" },
    metrics,
    scheduler,
    false,
  );
  assert.equal(typeof pressure, "function");
});

test("preview mode ignores the exporter", async () => {
  const pressure = gameplayPressure(
    { GAMEPLAY_DB_PRESSURE_URL: "https://db.example/metrics" },
    metrics,
    scheduler,
    true,
  );
  assert.equal((await pressure()).database, 0);
});
