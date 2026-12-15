# AGENTS.md — AI Studio Build Operating Invariants

> Synced into `/app/applet/AGENTS.md` and read automatically at the start of every task via `CUSTOM_INSTRUCTIONS.txt`.
> Update Project Snapshot & Segment Map during `studio-spec-discuss` (`stage1-gate.json`).

## 1. Project Snapshot
- **Project Name:** `[Set during studio-spec-discuss]`
- **AI Studio Framework:** `Next.js` | `React` | `Angular` | `XR Blocks` | `Android`
- **Persistence:** `Firebase (Firestore + Auth)` | `Cloud SQL (Postgres + Drizzle)` | `None`
- **Auth Model:** `1P Google/Firebase (in-memory token)` | `3P Manual OAuth (popup + APP_URL)` | `None`
- **Active Compute Split:** 4 GiB AI Studio (`localhost:3000`, `playwright-cli`) + `/tmp/studio-env` (`pixi.toml`) + 16 GiB GitHub Actions (`.github/workflows/ci.yml`)

## 2. Hard Engineering Rules (Read-Before-Write)
1. **Spec-Only Stop Gate:** When running Day-1 planning, write only under `segments/`, `.planning/`, `.env.example`, and `AGENTS.md`. Do NOT touch `app/` or `src/` until `.planning/stage1-gate.json` is `APPROVED`.
2. **Scope Discipline:** Implement only the active segment's `owned_paths`. Never weaken `CONSTRAINTS.md` or edit `SPEC.md` mid-build.
3. **Read-Before-Write & No Shortcuts:** Read target files and tests before modifying. Zero `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `.skip`/`.only`, or stub `throw new Error("not implemented")`.
4. **Three Strikes Rule:** If the same check fails 3 consecutive rounds, STOP and log root cause in `.planning/LEARNINGS.md`.
5. **Restore-Version Drift Rule:** Clicking **Restore version** resets disk files ONLY, not chat memory. Re-read `AGENTS.md` and `segments/` immediately after any restore.

## 3. AI Studio Runtime & Security Invariants
- **Port & Proxy:** App server MUST listen on `3000`. Behind Nginx `:8080`, `req.headers.host` resolves to `localhost:3000`—ALWAYS read `process.env.APP_URL` for OAuth `redirect_uri`, webhooks, and public links.
- **Secrets Vault:** Never expose server keys via `NEXT_PUBLIC_` or print secret values in text. Declare placeholder names in `.env.example`.
- **3P OAuth Iframe Safety:** Open external OAuth inside `window.open(providerAuthUrl)`. Cookies MUST use `HttpOnly; Secure; SameSite=None` (NO `Partitioned`) + `state` nonce cookie + `Origin` check on mutations.
- **Environment Hygiene:** Run missing CLI/Python tools (`jq`, `gh`, `rg`, `sqlite`) via `bash scripts/run-env.sh <cmd>` backed by `/tmp/studio-env`.

## 4. Verification Before Done
Never claim completion until relevant checks pass *after* your final edit: `npx tsc --noEmit`, `npm run lint`, `node scripts/floor-guard.mjs --all`, `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`, `curl` route checks, and `playwright-cli` on `http://localhost:3000` (`0` console errors).
