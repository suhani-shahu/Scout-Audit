import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { runUnattended } from "../dist/workflow.js";

test("unattended schedule honors a short test duration", async () => {
  const root = "runs/test-schedule";
  const previousMode = process.env.OMEGA_MODE;
  const previousDuration = process.env.NIGHT_WATCH_DURATION_MS;
  const previousInterval = process.env.NIGHT_WATCH_INTERVAL_MS;
  process.env.OMEGA_MODE = "demo";
  process.env.NIGHT_WATCH_DURATION_MS = "3000";
  process.env.NIGHT_WATCH_INTERVAL_MS = "1000";
  try {
    await rm(root, { recursive: true, force: true });
    await runUnattended("./fixture", root);
    const log = await readFile(`${root}/unattended.log`, "utf8");
    assert.match(log, /cycle-start/);
    assert.match(log, /cycle-end/);
    const end = log.match(/schedule-end cycles=(\d+) elapsed_ms=(\d+)/);
    assert.ok(end);
    assert.ok(Number(end[2]) >= 3000, `elapsed ${end[2]}ms was shorter than the configured duration`);
  } finally {
    if (previousMode === undefined) delete process.env.OMEGA_MODE; else process.env.OMEGA_MODE = previousMode;
    if (previousDuration === undefined) delete process.env.NIGHT_WATCH_DURATION_MS; else process.env.NIGHT_WATCH_DURATION_MS = previousDuration;
    if (previousInterval === undefined) delete process.env.NIGHT_WATCH_INTERVAL_MS; else process.env.NIGHT_WATCH_INTERVAL_MS = previousInterval;
  }
});
