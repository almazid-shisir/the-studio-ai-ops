---
name: studio-claim-verifier
description: Falsifies completion claims against the live running server, executes MDM Self-Audit verifying claims against disk and command output, runs realistic hostile input checks, floor-guard, studio-gate, curl probes, and playwright-cli browser checks on port 3000, and stamps Verified / Not verified receipts. Use when running final post-edit verification before reporting done or GitHub Sync.
---

# Studio Claim Verifier (Iron Law + MDM Self-Audit)

## Overview
Distilled from AI Rulebook's `claim-verifier`, `.claude/skills/verify/SKILL.md`, and `Self-Audit`: unit tests passing alone prove NOTHING. Your job is to try to falsify every completion claim by running the real app on `http://localhost:3000` with realistic/hostile inputs, auditing your own claims against actual files on disk, cleaning up temp artifacts, and stamping unambiguous `Verified:` / `Not verified:` evidence before **GitHub Sync**.

## When to Use
- At the end of EVERY Session `2..N` feature slice or bug fix before updating `PROGRESS.md` to `DONE`
- Before declaring readiness for **GitHub Sync** / `.github/workflows/ci.yml` (`16 GiB` cloud build)
- **Do NOT use** earlier terminal output from before your latest edit as evidence.

## Workflow
1. **Enumerate Every Claim Explicitly:**
   - List every acceptance criterion from `specs/0X-<slice>/SPEC.md`, every triggered item from `REVIEW.md`, and every change you plan to report.
2. **Run Deterministic Mechanical Gates (Post-Final-Edit):**
   - `npm run ops:verify` (`node scripts/floor-guard.mjs --all`, `node scripts/studio-gate.mjs`, `npm run lint --if-present`, `npm test --if-present`)
   - `npx tsc --noEmit` (if `tsconfig.json` exists)
   - Do NOT run heavy `npm run build` inside the 4 GiB AI Studio container while `:3000` dev server is running—leave full production `npm run build` to `.github/workflows/ci.yml` (`16 GiB`).
3. **Run the Real Product & Realistic Hostile Inputs (`http://127.0.0.1:3000`):**
   - Check whether port `3000` is already serving before starting a server (framework-agnostic `PORT=3000`, readiness polling up to 30s, and process-group + Playwright cleanup trap so no orphan Chromium/server drains 4 GiB RAM):
     ```bash
     DEV_PGID=""
     cleanup() { /usr/local/bin/playwright-cli close >/dev/null 2>&1 || true; if [ -n "$DEV_PGID" ]; then kill -- "-$DEV_PGID" 2>/dev/null || true; fi; }
     trap cleanup EXIT
     if ! curl -sS -m 2 -o /dev/null http://127.0.0.1:3000; then
       setsid bash -c 'PORT=3000 npm run dev' >/tmp/dev.log 2>&1 &
       DEV_PGID=$!
       for _ in $(seq 1 30); do curl -sS -m 1 -o /dev/null http://127.0.0.1:3000 && break; sleep 1; done
     fi
     ```
   - Run live HTTP checks against the active slice's `verify_url` (`node scripts/studio-gate.mjs --health-url "<verify_url>"`) plus valid `200` requests (`-H "Origin: http://127.0.0.1:3000"` for non-prod stateful mutations over HTTP `127.0.0.1`) AND verify `400`/`403` rejections on invalid payloads, bad `Origin` (`https://evil.test`), omitted `Origin`, and `'null'` `Origin` via `curl`.
   - Test with realistic inputs (`&` in strings, query parameters, non-ASCII/Bangla/RTL text, empty inputs)—never tidy toy inputs only.
   - Where parsers/protocols/formats were implemented, verify against an independent library/tool (or state explicitly under `Not verified:` if none available).
   - Run headless Chromium verification on `http://localhost:3000` (using `/usr/local/bin/playwright-cli --help` to confirm subcommands or `/ms-playwright` headless Chromium script with `--no-sandbox`) across Desktop (`1440px`) + Mobile (`390px`), verifying rendered DOM flows and **`0` uncaught page/console errors**.
4. **Execute MDM Self-Audit & Clean Up:**
   - Audit every claim you are about to report against actual files on disk and real post-edit outputs (NEVER chat memory!). If any item wasn't checked or failed, report it honestly or fix it first.
   - Close temporary Playwright browsers/scratch files and leave `/app/applet/` spotless (`PROGRESS.md` updated cleanly).
   - End with strict format:
     - `Verified: <exact commands run after last edit + real observed counts/outputs>`
     - `Not verified: <what could not be checked and why, or None>`
     - `Ready for GitHub Sync`

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Unit tests passed with mocked fetch, so the route works" | Mocked unit tests hide runtime env errors, Nginx proxy rewrites, hydration crashes, and DB schema drift; verify the live app on `:3000`. |
| "Only edited one text string after running tests earlier" | Any file edit invalidates prior evidence; re-run gates and report fresh post-edit receipts. |

## Red Flags
- Writing `Verified:` for a command or URL check not executed *after* the last file modification
- Ignoring Playwright console errors or leaving `Not verified` gaps hidden
- Claiming CI passed without actually pushing via **GitHub Sync**

## Verification
- [ ] `node scripts/floor-guard.mjs --all` & `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000` passed after final edit
- [ ] `npx tsc --noEmit`, `npm run lint --if-present`, `npm test`, `curl` (`200` + `400`/`403`), and `playwright-cli` passed (`0` console errors)
- [ ] MDM Self-Audit completed and final `Verified:` / `Not verified:` lines match observed reality
