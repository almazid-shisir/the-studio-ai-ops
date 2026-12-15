---
name: studio-verify
description: Enforces fresh post-edit verification using tsc, lint, studio-gate.mjs, curl API probes, and headless playwright-cli browser checks on port 3000. Use before claiming completion, preparing GitHub Sync, or triggering 16 GB CI builds.
---

# Studio Verify (Iron Law + Playwright Browser Check)

## Overview
Prohibits completion claims without fresh verification output collected *after* the final edit—combining static hygiene (`studio-gate.mjs`), compiler/lint checks, HTTP route probes (`200` + `400`/`403`), and real headless Chromium inspection via `playwright-cli` (`/ms-playwright`).

## When to Use
- Before reporting any feature, bugfix, or segment complete in AI Studio chat
- Before clicking **GitHub** Sync to trigger `.github/workflows/ci.yml` (`16 GB` runner)
- **Do NOT use** memory of earlier passing commands as proof after later file edits.

## Workflow
1. Run static & spec hygiene gate: `node scripts/studio-gate.mjs`
2. Run project typecheck/lint/tests: `npx tsc --noEmit`, `npm run lint`, and `npm test` (if present).
3. Probe live server on `http://127.0.0.1:3000`: verify key GET/POST `/api/*` status codes (`200` valid, `400`/`403` invalid) with zero secret leaks.
4. Run headless Chromium check via `/usr/local/bin/playwright-cli` against `http://localhost:3000` to confirm key UI flows render with **zero console/page errors**.
5. Stamp receipts (`Verified: <cmd> -> <exit 0 / output>`, `Not verified: <what or None>`) and remind user if ready for **GitHub Sync**.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Build succeeded earlier, only a small CSS/TS tweak happened" | Any edit invalidates prior evidence; re-run build, `studio-gate.mjs`, and browser check. |
| "API route compiled, so UI works" | Compilation does not catch client hydration crashes, runtime exceptions, or broken proxy URLs. |

## Red Flags
- Claiming "looks good", "should work", or "probably passes" without command output
- Skipping `playwright-cli` check on frontend changes
- Reporting `GitHub` synced automatically (AI Studio requires clicking Sync or explicit push)

## Verification
- [ ] `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000` exited `0` after final edit
- [ ] Typecheck, lint, tests, and `playwright-cli` UI audit reported `0` errors
