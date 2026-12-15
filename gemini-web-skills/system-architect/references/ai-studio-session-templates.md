# AI Studio Session Blueprint Templates (MDM + the-studio-ai-ops v2)

Pair the finalized Google Doc `SPEC.md` with the public **`the-studio-ai-ops`** harness (`https://github.com/almazid-shisir/the-studio-ai-ops`), which injects all 7 MDM execution/verification skills, `REVIEW.md`, `prebuild` hooks, `floor-guard.mjs`, `checks-before-coding.mjs`, `pixi` hydration (`/tmp/studio-env`), `setup-system.sh`, and `.github/workflows/ci.yml` into any fresh AI Studio `Next.js` or `React` app in one command.

---

## Template A — AI Studio `Custom instructions` (Paste in Advanced Settings)
Give this exact directive to the user right after generating the Google Doc:
```text
1. Mandatory Boot & Anti-Slop Protocol: At the start of every task, check and read `/AGENTS.md`, `/GEMINI.md`, `/PROGRESS.md`, `/specs/00-architecture.md` (if present), and list `/.gemini/skills/`. Match your task to the exact skill (`studio-bootstrap` in Session 1, `studio-feature-builder` / `studio-bug-fixer` / `studio-ui-craft` / `studio-simplify` / `studio-code-review` / `studio-claim-verifier` in Session 2..N) and read its `SKILL.md` with `view_file` before planning or editing.
2. MDM Execution Discipline & Drift Override: Follow `Restate -> Inspect Read-Only -> Run node scripts/checks-before-coding.mjs <paths> -> Plan -> Small Chunks (one file at a time)`. Current task instructions and files on disk override stale chat memory (especially after **Restore version**). ZERO placeholder omissions (`// ... rest of`, `// TODO:`, `/* TODO */`), dummy mock arrays, `@ts-ignore`, or `.skip`.
3. Bootstrap Stop Gate: When running Session 1 (`studio-bootstrap`) from `SPEC.md`, write ONLY `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `LEARNINGS.md`, `pixi.toml`/`pixi.lock`, `scripts/setup-system.sh`, `.env.example`, and `specs/` folders (`SPEC.md` + `PROMPT.md` per slice), then STOP before modifying `/app/` or `/src/`.
4. AI Studio Runtime & Security Invariants: Server MUST listen on port `3000`; ALWAYS read `process.env.APP_URL` for public/OAuth URLs (NEVER `req.headers.host` or `nextUrl.origin`); zero secrets in `NEXT_PUBLIC_*`; 3P OAuth uses `window.open` and `HttpOnly; Secure; SameSite=None` (NO `Partitioned`) + `Origin` CSRF validation; keep CLI tools in `/tmp/studio-env` via `bash scripts/run-env.sh <cmd>` and OS packages in `scripts/setup-system.sh`. Never commit `.pixi` or `>50 MB` binary archives into Git.
5. Claim Verification & Self-Audit Gate: Never report done until `node scripts/floor-guard.mjs --all`, `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`, `npx tsc --noEmit`, `npm run lint`, tests, `curl` (`200` + `400`/`403` + realistic hostile inputs), and `/usr/local/bin/playwright-cli` on `http://localhost:3000` (`0` console errors) pass AFTER your final edit. Audit claims against disk and end with `Verified:` / `Not verified:`.
```

---

## Template B — AI Studio Session 1 Bootstrap Prompt (Attach Downloaded `SPEC.md`)
Emit this tailored prompt right after generating the Google Doc:
```text
## Objective (SESSION 1 BOOTSTRAP ONLY — ZERO app/ OR src/ APPLICATION CODE)
Attach/read `/SPEC.md`. We are bootstrapping our **[PROJECT_NAME]** workspace ([FRAMEWORK] / [PERSISTENCE] / [AUTH_MODEL]) using the MDM + `the-studio-ai-ops` agent harness before any feature coding begins.

## Mandatory Steps (Execute in Exact Order, Then STOP)
1. Inject Harness Non-Destructively:
   Run `curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash` inside `/app/applet/` to install `/.gemini/skills/`, `scripts/`, `templates/`, `REVIEW.md`, `AGENTS.md`, `GEMINI.md`, `pixi.toml`, `.github/workflows/ci.yml`, and `prebuild`/`ops:verify` package.json hooks without overwriting starter runtime files.
2. Read `/AGENTS.md` and `/.gemini/skills/studio-bootstrap/SKILL.md` via `view_file`.
3. Configure Toolchain & Root OS Dependencies:
   - Update `/pixi.toml` with the minimal required CLI/toolchain dependencies from `SPEC.md`, then run `bash scripts/run-env.sh --sync-only` to generate deterministic `pixi.lock` inside `/tmp/studio-env` cache (NEVER commit `.pixi/` or >50 MB binary zips to Git).
   - If `SPEC.md` requires Debian OS libraries unavailable in Pixi, populate `APT_PACKAGES=(...)` in `scripts/setup-system.sh` (`uid=0` root non-interactive apt + `apt-get clean`) and execute `bash scripts/setup-system.sh` once.
4. Populate Constitutional Files:
   - Update `/AGENTS.md` (Project Snapshot & invariants) and mirror an exact copy to `/GEMINI.md`.
   - Tailor `/REVIEW.md` `Triggered by:` rules for this codebase's API, auth, DB, and UI surfaces.
   - Update `/.env.example` with empty secret key placeholders from `SPEC.md` (NEVER raw values).
   - Write `/PROGRESS.md` listing every vertical slice cleanly.
5. Split `SPEC.md` into Vertical Feature Folders (`/specs/`):
   - Write `/specs/00-architecture.md` (DB schemas, shared TypeScript contracts, error envelopes, pinned OSS adapters).
   - For every vertical slice (`01..NN`), create `/specs/0X-<slice>/SPEC.md` AND `/specs/0X-<slice>/PROMPT.md` (structured with Goal, `owned_paths`, `checks-before-coding.mjs`, MDM small-chunk discipline, and full `studio-claim-verifier` verification gates).
6. Run `node scripts/floor-guard.mjs --all && node scripts/studio-gate.mjs` and confirm exit `0`.

## Hard Stop Gate
STOP immediately before creating or editing `/app/` or `/src/` source files. Report generated files, `pixi.lock` / `setup-system.sh` status, and slice queue so I can click **Export -> Push to GitHub**.
```

---

## Template C — Session 2..N Fresh Builder Launch Command
User opens a brand-new AI Studio session via **New App → Import from GitHub**, pastes `Custom instructions`, enables **Plan mode**, and sends just:
```text
Read /AGENTS.md, /GEMINI.md, /PROGRESS.md, /specs/00-architecture.md, and execute /specs/01-<slice>/PROMPT.md strictly. Run checks-before-coding first and present your plan before editing files.
```

---

## Template D — Required `specs/0X-<slice>/PROMPT.md` Structure (Written by Session 1)
Ensure Session 1 writes each slice `PROMPT.md` in this exact format:
```markdown
# Execution Prompt — Slice 0X: [SLICE_NAME]

## Context & Scope (MDM Brief)
- Architecture Contract: `specs/00-architecture.md`
- Slice Spec: `specs/0X-<slice>/SPEC.md`
- Allowed `owned_paths`: `[EXACT_PATHS]` (do NOT modify unrelated slices)
- Explicit Non-Goals: `[NON_GOALS]`
- Runtime Rules: Port `3000`, `process.env.APP_URL` only, zero `NEXT_PUBLIC_` secrets, `SameSite=None` (NO `Partitioned`) + `Origin` check.

## Mandatory Execution Order
1. Hydrate env: `bash scripts/run-env.sh --sync-only` (and `bash scripts/setup-system.sh` if container restarted with OS packages listed).
2. Read `/.gemini/skills/studio-feature-builder/SKILL.md`, `/specs/00-architecture.md`, and `/specs/0X-<slice>/SPEC.md`. Restate goal & constraints concisely.
3. Run `node scripts/checks-before-coding.mjs [OWNED_PATHS]` to load triggered `REVIEW.md` gates, then inspect existing helpers read-only (`Chesterton's Fence`) and draft a concrete plan (wait for approval in Plan mode).
4. Write failing tests first (TDD `RED`) covering happy paths, `400`/`403` errors, and realistic hostile inputs (`&`, query params, non-ASCII, empty payloads) using isolated throwaway state. Implement one file at a time behind thin OSS adapters (`lib/adapters/*`) inside `owned_paths` until tests pass (`GREEN`). On 3 identical check failures, halt and log in `LEARNINGS.md`.
5. Simplify cleanly (`studio-simplify`), run `studio-ui-craft` if UI changed, and execute `studio-code-review`.
6. Execute `studio-claim-verifier` AFTER your final edit:
   - `node scripts/floor-guard.mjs --all`
   - `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`
   - `npm run build` (triggers `prebuild` hook cleanly)
   - `npx tsc --noEmit`, `npm run lint`, `npm test`
   - Live `curl` (`200` + `400`/`403`) & `/usr/local/bin/playwright-cli` (`1440px` + `390px`, `0` console errors)
   - MDM Self-Audit against disk files, update `PROGRESS.md` -> `DONE`, and end with `Verified:` / `Not verified:` + GitHub Sync readiness.
```
