# Scout Audit

A small, read-only onboarding checker for the Night Shift hackathon. It scans `README.md` local links and `package.json` scripts, reports deterministic findings, and writes review-only suggestions.

## Requirements and setup

Node.js **22.18.0 or newer** and npm are required.

```sh
npm install
npm run check
npm start -- ./fixture
```

Runs create `runs/<timestamp>/checkpoint.json`, `events.log`, and `morning-report.md`; `runs/omega-runtime/` is the durable Omega harness state. Scout and Reviewer are separate Omega agent processes. Reviewer independently rechecks each Scout finding against repository files and records accepted/rejected status with evidence. The checkpoint records each completed step, so `--resume` skips completed Scout work and resumes at Reviewer, or skips both after a completed review. Findings do not make the CLI fail—exit code 1 is reserved for workflow/runtime errors. Suggestions are never applied.

## Omega workflow

The workflow uses the exact `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` packages; no `@omega` packages are used. It starts an Omega `defineHarness` with a durable `rootDir`, runs a real `defineAgentProcess` for the deterministic scan, and stops the harness cleanly. The harness budget sets model cost and token limits to zero, so no model calls are made. Resume loads the newest scan checkpoint; the Omega runtime also rehydrates its process/runtime state from `runs/omega-runtime`. Hackathon mode is the default and fails if Omega cannot start or its process does not complete. Demo mode (`OMEGA_MODE=demo`) alone permits the narrow `invalid_workspace` deterministic fallback; fallback runs are explicitly logged with `fallback_used` and are not reported as successful Omega runs. Every run log records `omega_started`, `omega_completed`, `fallback_used`, and/or `omega_error`. Unattended mode is available with `npm start -- ./fixture --unattended`; it logs schedule start/end, every cycle start/end, and final elapsed duration, then remains alive through the configured deadline. It schedules deterministic cycles for six hours by default, with `NIGHT_WATCH_INTERVAL_MS` controlling the interval. It performs no model calls by default. A six-hour uninterrupted run completed in WSL on 2026-12-18: six cycles, 21,600,114 ms elapsed. The run log excerpt is in [docs/evidence/six-hour-run-2026-12-18.log](docs/evidence/six-hour-run-2026-12-18.log). The automated schedule test uses a three-second duration only.

## SonarQube Cloud

`sonar-project.properties` configures SonarQube Cloud analysis. Set `SONAR_TOKEN` and `SONAR_ORGANIZATION` locally, run `npm run sonar`, and require the remote quality gate to pass. Record the gate with `SONAR_QUALITY_GATE=PASSED npm run quality-gate`; missing or failed gates exit nonzero in CI. Credentials are never committed.

## Safety

The scanner reads the target and writes only this project's `runs/` directory. It does not modify the target, publish, create GitHub repositories, or use paid APIs. `fixture/` intentionally contains a broken local link and suspicious script for a safe demo.
