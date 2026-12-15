# AI Studio Session Blueprint Templates (MDM + `the-studio-ai-ops` v2)

Pair the finalized `SPEC.md` with the public **`the-studio-ai-ops`** harness (`https://github.com/almazid-shisir/the-studio-ai-ops`), which injects all 7 MDM execution/verification skills, `REVIEW.md`, `prebuild` hooks, `floor-guard.mjs`, `checks-before-coding.mjs`, `pixi` hydration (`/tmp/studio-env`), `setup-system.sh`, and `.github/workflows/ci.yml` into any fresh AI Studio `Next.js` or `React` app in one command.

---

## Template A — AI Studio `Custom instructions` (Paste in Advanced Settings)
Give this exact directive to the user right after generating the Google Doc:
```text
1. Mandatory Boot & Anti-Slop Protocol: At the start of every task (except Session 1 pre-bootstrap before `scripts/` and `AGENTS.md` are installed), read `AGENTS.md`, `PROGRESS.md`, `specs/00-architecture.md` (if present), and list `.gemini/skills/`. Match your task to the active skill (`studio-bootstrap` in Session 1, or `studio-feature-builder` / `studio-bug-fixer` / `studio-ui-craft` / `studio-simplify` / `studio-code-review` / `studio-claim-verifier` in Session 2..N) and read its `SKILL.md` before planning or editing.
2. MDM Plan-First Execution & Drift Override: Follow `Restate -> Inspect Read-Only -> Run node scripts/checks-before-coding.mjs <owned_paths> -> Plan -> Approve -> Execute (Small Chunks, one file at a time)`. NEVER mutate files or run write/install shell commands before Plan approval in Plan Mode. Disk files and current instructions override stale chat memory (especially after **Restore version**). ZERO placeholder omissions (`// ... rest of`, `// TODO:`, `# TODO:` in Python, `/* TODO */`), dummy mock arrays, `@ts-ignore`, or `.skip`.
3. Bootstrap Stop Gate: During Session 1 (`studio-bootstrap`) from `SPEC.md`, generate/update ONLY `SPEC.md` (saved if attached), `AGENTS.md`, `GEMINI.md` (via `node scripts/studio-gate.mjs --sync-rules`), `REVIEW.md`, `PROGRESS.md`, `LEARNINGS.md`, `pixi.toml`/`pixi.lock`, `scripts/setup-system.sh`, `package.json`/`package-lock.json` + ESLint/`vite.config.*` config (ignoring `.gemini/**`, `scripts/**`, `.pixi/**`), `.github/workflows/ci.yml`, `.env.example`, and `specs/` folders (`00-architecture.md` + `01..NN/{SPEC.md,PROMPT.md}`), then STOP cleanly before writing app features under `app/` or `src/`.
4. AI Studio Runtime, Proxy & 4 GiB RAM Invariants: Server listens on port `3000`; ALWAYS build redirects/callbacks from `process.env.APP_URL` (NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`); set `serverActions.allowedOrigins` from `APP_URL` host if Next.js Server Actions are used; zero secrets in `NEXT_PUBLIC_*`/`VITE_*`/`REACT_APP_*`. 3P OAuth MUST launch `window.open('/api/auth/start')` (top-level popup sets `oauth_state` cookie first-party on `APP_URL`), validate `window.opener.postMessage` strict `targetOrigin`/`event.origin` against `APP_URL` origin, set `HttpOnly; SameSite=None; Secure` (`SameSite=Lax` without `Secure` only for plain-HTTP non-prod loopback, NO `Partitioned`), and return a short-lived memory-only bearer token fallback if iframe cookies are blocked. State-mutating routes fail closed in production if `APP_URL` is missing/invalid, reject absent/`'null'` `Origin` with `403`, and accept loopback `http://localhost:3000`/`http://127.0.0.1:3000` ONLY when `NODE_ENV !== 'production'`. Hydrate tools into `/tmp/studio-env` via `bash scripts/run-env.sh` (`--update-lock --sync-only` after editing `pixi.toml`), use `@electric-sql/pglite` (`--maxWorkers=1`) locally and `postgres:16` in CI for Cloud SQL, and NEVER run `npm run build` inside the 4 GiB container while `:3000` dev server runs.
5. Claim Verification & Self-Audit Gate: Never report done until `npm run ops:verify`, `npx tsc --noEmit`, `node scripts/studio-gate.mjs --health-url "<slice_verify_url>"`, `curl` (`200` + `-H "Origin: http://127.0.0.1:3000"` + `403` bad/missing/`null` `Origin` + realistic hostile inputs), and `/usr/local/bin/playwright-cli` on `http://localhost:3000` (`0` console errors, cleaned up on exit) pass AFTER your final edit. Audit claims against disk files and end with `Verified:` / `Not verified:`.
```

---

## Template B — AI Studio Session 1 Bootstrap Prompt (Attach Downloaded `SPEC.md`)
Emit this tailored prompt right after generating the Google Doc:
```text
## Objective (SESSION 1 BOOTSTRAP ONLY — ZERO app/ OR src/ FEATURE CODE)
Read the attached `SPEC.md` (and save it cleanly to `SPEC.md` in workspace root if not already saved on disk). We are bootstrapping **[PROJECT_NAME]** ([FRAMEWORK] / [PERSISTENCE] / [AUTH_MODEL]) using MDM + `the-studio-ai-ops` before feature coding starts.

## Mandatory Steps (Execute in Exact Order, Then STOP)
1. Inject Harness Non-Destructively:
   Run `curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash` in workspace root to install `.gemini/skills/`, runtime `scripts/`, `templates/`, `REVIEW.md`, `AGENTS.md`, `GEMINI.md`, `pixi.toml`, `.github/workflows/ci.yml`, clean `.env.example`, and `prebuild`/`ops:verify` package.json hooks without overwriting starter app code.
2. Read `AGENTS.md` and `.gemini/skills/studio-bootstrap/SKILL.md`.
3. Configure Toolchain, Port/Test/Lint Runner & Root OS Packages:
   - Update `pixi.toml` minimally from `SPEC.md`, then run `bash scripts/run-env.sh --sync-only` (or `--update-lock --sync-only` if updating existing `pixi.lock`; cache is auto-cleaned, NEVER commit `.pixi/` or >50 MB zips to Git).
   - If `SPEC.md` requires Debian OS libraries unavailable in Pixi, populate `APT_PACKAGES=(...)` in `scripts/setup-system.sh` (`uid=0` non-interactive apt + clean) and run `bash scripts/setup-system.sh`.
   - Install `vitest` (and `eslint` if missing) as `devDependency`, setting `"test": "vitest run --passWithNoTests --maxWorkers=1"` and `"lint": "eslint ."` in `package.json`. Create/update non-interactive ESLint config ignoring `.gemini/**`, `scripts/**`, and `.pixi/**`. If React/Vite, pin `server: { host: '127.0.0.1', port: 3000 }` in `vite.config.*`. If Cloud SQL (`Postgres + Drizzle`), install `@electric-sql/pglite` devDependency and uncomment BOTH `services.postgres` and `DATABASE_URL` in `.github/workflows/ci.yml`.
4. Populate Constitutional Files:
   - Update `AGENTS.md` (Project Snapshot & invariants) and run `node scripts/studio-gate.mjs --sync-rules` to sync `GEMINI.md`.
   - Tailor `REVIEW.md` `Triggered by:` rules for API, auth, DB, and UI surfaces.
   - Declare empty secret placeholder keys from `SPEC.md` in `.env.example` (NEVER raw values).
   - Write `PROGRESS.md` setting `00-arch` to `DONE` and each slice `01..NN` to `PENDING`.
5. Split `SPEC.md` into Vertical Feature Folders (`specs/`):
   - Write `specs/00-architecture.md` (DB schemas, shared TypeScript contracts, error envelopes, pinned OSS adapters, disjoint ownership matrix).
   - For every vertical slice (`01..NN`), create `specs/0X-<slice>/SPEC.md` (required YAML frontmatter with unique `id`, `depends_on`, non-empty disjoint `owned_paths`, `verify_url`) AND `specs/0X-<slice>/PROMPT.md` matching `templates/PROMPT.template.md`.
6. Run `node scripts/floor-guard.mjs --all`, `node scripts/studio-gate.mjs`, and smoke `npm run lint --if-present && npm test --if-present` and confirm exit `0`.

## Hard Stop Gate
STOP immediately before touching `app/` or `src/` runtime feature files. Report generated files, `.env.example` keys the user must copy into **Settings -> Secrets**, `pixi.lock` / `setup-system.sh` status, and slice queue so the user can fill Secrets and click **Export -> Push to GitHub**.
```

---

## Template C — Session `2..N` Fresh Builder Launch Command
User opens a brand-new AI Studio session via **New App → Import from GitHub**, checks the Multi-Account Handoff Checklist (if switching Google Pro accounts: re-fill **Settings -> Secrets** from `.env.example`, and update any 3P OAuth provider callback URLs to the new `APP_URL`), pastes `Custom instructions`, enables **Plan mode**, and sends:
```text
Read AGENTS.md, PROGRESS.md, specs/00-architecture.md, and execute the next PENDING slice PROMPT.md under specs/ (`specs/0X-<slice>/PROMPT.md`) strictly. Inspect read-only, run checks-before-coding first, and present your Plan before editing files or running install scripts.
```

---

## Template D — Required `specs/0X-<slice>/PROMPT.md` Structure (Written by Session 1)
Ensure Session 1 writes each slice `PROMPT.md` matching `templates/PROMPT.template.md` verbatim (`Phase 1 — Read-Only Plan Mode` -> wait for approval -> `Phase 2 — Execute` with `run-env.sh`, TDD + `@electric-sql/pglite`, `setsid` `:3000` wait loop + cleanup trap, `npm run ops:verify`, `tsc`, `studio-gate --health-url`, `-H "Origin: http://127.0.0.1:3000"` `curl` + `403` bad/missing/`null` `Origin` probes, `/usr/local/bin/playwright-cli` Desktop `1440x900` + Mobile `390x844`, and `Verified:` / `Not verified:`).
