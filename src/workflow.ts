import { access, appendFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineHarness } from "@future-agi/omega-sdk";
import { scanRepository } from "./scanner.js";
import type { Finding, ScanResult } from "./types.js";

type Checkpoint = { stage: "scout-complete" | "review-complete"; scout: ScanResult; result?: ScanResult };
type EventWriter = (event: string) => Promise<void>;

async function runAgent<T>(harness: Awaited<ReturnType<Awaited<ReturnType<typeof defineHarness>>["start"]>>, name: string, main: () => Promise<T>, mode: string, log: EventWriter): Promise<T> {
  const agent = harness.defineAgentProcess({ name, duty: "Perform one deterministic onboarding workflow step.", scopes: ["read-only"], main });
  try {
    const execution = await agent.start();
    if (execution.value && execution.record.status === "stopped") return execution.value;
    throw execution.error ?? new Error(`Omega agent ${name} ended with ${execution.record.status}`);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException & { code?: string }).code;
    await log(`omega_error=${JSON.stringify(error instanceof Error ? error.message : String(error))}`);
    if (code === "invalid_workspace" && mode === "demo") {
      await log(`fallback_used agent=${name}`);
      return main();
    }
    throw error;
  }
}

async function reviewScout(scout: ScanResult): Promise<ScanResult> {
  const findings: Finding[] = [];
  for (const finding of scout.findings) {
    let status: "accepted" | "rejected" = "rejected";
    let evidence = "No independent evidence matched this finding.";
    if (finding.code === "BROKEN_README_LINK") {
      const raw = finding.message.split(": ").pop() ?? "";
      try { await access(path.resolve(scout.target, raw.split("#")[0])); evidence = `Independent access check found ${raw}.`; }
      catch { status = "accepted"; evidence = `Independent access check confirmed missing ${raw}.`; }
    } else if (finding.code === "SUSPICIOUS_SCRIPT" || finding.code === "EMPTY_SCRIPT") {
      try {
        const pkg = JSON.parse(await readFile(path.join(scout.target, "package.json"), "utf8")) as { scripts?: Record<string, string> };
        const name = finding.message.match(/'([^']+)'/)?.[1] ?? "";
        const command = pkg.scripts?.[name] ?? "";
        if ((finding.code === "EMPTY_SCRIPT" && !command.trim()) || (finding.code === "SUSPICIOUS_SCRIPT" && /TODO|REPLACE_ME|does-not-exist/i.test(command))) {
          status = "accepted"; evidence = `Independent package.json check confirmed scripts.${name}=${JSON.stringify(command)}.`;
        } else evidence = `Independent package.json check found scripts.${name}=${JSON.stringify(command)} without the reported defect.`;
      } catch { evidence = "Independent package.json read failed; finding rejected."; }
    }
    findings.push({ ...finding, review: { status, evidence } });
  }
  return { ...scout, findings };
}

function morningReport(result: ScanResult): string {
  return [`# Newcomer Night Watch morning report`, ``, `Target: ${result.target}`, `Findings: ${result.findings.length}`, ``, ...result.findings.flatMap((f) => [`- **${f.severity}** ${f.code}: ${f.message} (${f.source}${f.line ? `:${f.line}` : ""})`, `  - Review: **${f.review?.status ?? "pending"}** — ${f.review?.evidence ?? "Not reviewed."}`]), ``, `## Review-only suggestions`, ...result.suggestions.map((s) => `- ${s.file}: ${s.proposedChange}`)].join("\\n") + "\\n";
}

export async function runWorkflow(target: string, runRoot = "runs", resume = false): Promise<ScanResult> {
  await mkdir(runRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-"), runDir = path.join(runRoot, stamp);
  await mkdir(runDir, { recursive: true });
  const mode = process.env.OMEGA_MODE === "demo" ? "demo" : "hackathon";
  const events: string[] = [];
  const log: EventWriter = async (event) => { events.push(event); await writeFile(path.join(runDir, "events.log"), `${new Date().toISOString()} mode=${mode} ${events.join(" ")}\\n`); };
  let checkpoint: Checkpoint | undefined;
  if (resume) {
    const dirs = (await readdir(runRoot, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => b.name.localeCompare(a.name));
    for (const dir of dirs) { try { checkpoint = JSON.parse(await readFile(path.join(runRoot, dir.name, "checkpoint.json"), "utf8")) as Checkpoint; break; } catch { /* try older checkpoint */ } }
  }
  let scout = checkpoint?.scout;
  let result = checkpoint?.result;
  if (!result) {
    const omegaTemp = await mkdtemp(path.join(tmpdir(), "newcomer-night-watch-"));
    const previousTemp = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
    process.env.TEMP = omegaTemp;
    process.env.TMP = omegaTemp;
    process.env.TMPDIR = omegaTemp;
    try {
      const harness = await defineHarness({ name: "newcomer-night-watch", rootDir: path.join(runRoot, "omega-runtime"), sandbox: "local", budgetDefaults: { maxCostUsd: 0, maxTokens: 0, maxWallMs: 30_000 } }).start();
      await log("omega_started");
      try {
        if (!scout) {
          scout = await runAgent(harness, "scout", () => scanRepository(target), mode, log);
          await writeFile(path.join(runDir, "checkpoint.json"), JSON.stringify({ stage: "scout-complete", scout }, null, 2));
        }
        result = await runAgent(harness, "reviewer", () => reviewScout(scout!), mode, log);
        await writeFile(path.join(runDir, "checkpoint.json"), JSON.stringify({ stage: "review-complete", scout, result }, null, 2));
        await writeFile(path.join(runDir, "morning-report.md"), morningReport(result));
        await log("omega_completed");
      } finally { await harness.stop(); }
    } finally {
      for (const key of ["TEMP", "TMP", "TMPDIR"] as const) {
        const value = previousTemp[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await rm(omegaTemp, { recursive: true, force: true });
    }
  } else {
    await log("checkpoint_resumed stage=review-complete");
    await writeFile(path.join(runDir, "morning-report.md"), morningReport(result));
    await writeFile(path.join(runDir, "checkpoint.json"), JSON.stringify({ stage: "review-complete", scout, result }, null, 2));
  }
  return result;
}

export async function runUnattended(target: string, runRoot = "runs"): Promise<void> {
  const durationMs = Number(process.env.NIGHT_WATCH_DURATION_MS ?? 6 * 60 * 60 * 1000);
  const intervalMs = Number(process.env.NIGHT_WATCH_INTERVAL_MS ?? 60 * 60 * 1000);
  await mkdir(runRoot, { recursive: true });
  const startedAt = Date.now();
  const deadline = startedAt + durationMs;
  let nextCycleAt = startedAt;
  let cycle = 0;
  const scheduleLog = path.join(runRoot, "unattended.log");
  await appendFile(scheduleLog, `${new Date(startedAt).toISOString()} schedule-start duration_ms=${durationMs} interval_ms=${intervalMs}\\n`);
  while (Date.now() < deadline) {
    const waitMs = Math.max(0, nextCycleAt - Date.now());
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs));
    if (Date.now() >= deadline) break;
    cycle += 1;
    const cycleStarted = Date.now();
    await appendFile(scheduleLog, `${new Date(cycleStarted).toISOString()} cycle-start cycle=${cycle}\\n`);
    await runWorkflow(target, runRoot, false);
    const cycleEnded = Date.now();
    await appendFile(scheduleLog, `${new Date(cycleEnded).toISOString()} cycle-end cycle=${cycle} elapsed_ms=${cycleEnded - cycleStarted}\\n`);
    nextCycleAt = startedAt + cycle * intervalMs;
  }
  const remaining = deadline - Date.now();
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  const finishedAt = Date.now();
  await appendFile(scheduleLog, `${new Date(finishedAt).toISOString()} schedule-end cycles=${cycle} elapsed_ms=${finishedAt - startedAt}\\n`);
}
