# AGENTS.md — AI Studio Build Operating Invariants

> Loaded automatically at the start of every task via AI Studio `Custom instructions`.
> Update Project Snapshot & Segment Map when Day-1 specs lock (`stage1-gate.json`).

## 1. Project Snapshot
- **Project Name:** `[Fill during studio-spec-discuss]`
- **AI Studio Framework:** `Next.js` | `React` | `Angular` | `XR Blocks` | `Android`
- **Persistence:** `Firebase (Firestore + Auth)` | `Cloud SQL (Postgres + Drizzle)` | `None`
- **Auth Model:** `1P Google/Firebase (in-memory token)` | `3P Manual OAuth (popup + APP_URL)` | `None`
- **Active Compute Split:** 4 GiB AI Studio (`localhost:3000`, `playwright-cli`) + `/tmp/studio-env` (`pixi.toml`) + 16 GiB GitHub Actions (`.github/workflows/ci.yml`)

## 2. Hard Engineering Rules (Read-Before-Write)
1. **Spec-Only Stop Gate:** When executing Day-1 planning, write only under `segments/`, `.planning/`, `.env.example`, and `AGENTS.md`. Do NOT touch `app/` or `src/` until `.planning/stage1-gate.json` is `APPROVED`.
2. **Scope Discipline:** Implement only the active segment's `owned_paths`. Never weaken `CONSTRAINTS.md` or edit `SPEC.md` mid-build—record formal deltas first.
3. **Read-Before-Write & No Shortcuts:** Read target files and tests before modifying. Zero `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `.skip`/`.only`, or stub `throw new Error("not implemented")`.
4. **Three Strikes Rule:** If the same check fails 3 consecutive times, STOP, log root cause + exact error output in `.planning/LEARNINGS.md`, and pause for resolution.
5. **Restore-Version Drift Rule:** Clicking **Restore version** resets disk files ONLY, not chat memory. Re-read `AGENTS.md` and `segments/` immediately after any restore.

## 3. AI Studio Runtime & Security Invariants
- **Port & Proxy:** App server MUST listen on `3000` (`DEFAULT_APP_PORT=3000`). Behind Nginx `:8080`, `req.headers.host` resolves to `localhost:3000`—ALWAYS read `process.env.APP_URL` for OAuth `redirect_uri`, webhooks, and public links.
- **Secrets Vault:** Never expose server keys with `NEXT_PUBLIC_` (never print tokens/prefixes/lengths in text). Document required env names as empty placeholders in `.env.example` so Settings -> Secrets exposes them.
- **3P OAuth Iframe Safety:** Open external OAuth inside `window.open(providerAuthUrl)` (never in iframe, never internal `/auth/login`). Cookies MUST use `HttpOnly; Secure; SameSite=None` (NEVER `Partitioned`), paired with constant-time `state` nonce cookie + strict `Origin === new URL(process.env.APP_URL).origin` check on cookie-authenticated mutations.
- **Environment Hygiene:** Keep `/app/applet/` lean; run Python/CLI binaries (`jq`, `gh`, `rg`, `sqlite`) via `bash scripts/run-env.sh <cmd>` backed by `/tmp/studio-env`.

## 4. Verification Before Done (Iron Law)
Never claim completion until **all** relevant checks pass *after* your final file edit:
1. Build / Typecheck (`npx tsc --noEmit`, `npm run build` if production check requested)
2. Lint (`npm run lint`)
3. Static & Studio Hygiene Gate (`node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs`)
4. Live Server & Browser Audit against `http://localhost:3000` (`curl` on new `/api/*` + `playwright-cli` verifying zero console/runtime errors)
