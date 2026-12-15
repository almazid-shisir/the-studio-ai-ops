# AGENTS.md — AI Studio Build Operating Invariants

> Keep `AGENTS.md` and `GEMINI.md` identical (`studio-gate.mjs` fails on drift).
> Loaded automatically via AI Studio `Custom instructions` at the start of every task.

## 1. Project Snapshot
- **Project Name:** `[Set during studio-bootstrap]`
- **AI Studio Framework:** `Next.js` | `React` | `Angular` | `XR Blocks` | `Android`
- **Persistence:** `Firebase (Firestore + Auth)` | `Cloud SQL (Postgres + Drizzle)` | `None`
- **Auth Model:** `1P Google/Firebase (in-memory token)` | `3P Manual OAuth (popup + APP_URL)` | `None`
- **Compute Split:** 4 GiB AI Studio (`localhost:3000`, `playwright-cli`) + `/tmp/studio-env` (`pixi.lock`) + 16 GiB GitHub Actions (`.github/workflows/ci.yml`)

## 2. MDM Engineering Work Rules (Non-Negotiable)
1. **Restate -> Inspect -> Checks -> Plan -> Small Chunks:** Read `AGENTS.md`, `PROGRESS.md`, `specs/00-architecture.md`, and run `node scripts/checks-before-coding.mjs <owned_paths>` BEFORE editing code. Edit one logical file at a time; never one-shot entire subsystems.
2. **Bootstrap Stop Gate:** During Session 1 (`studio-bootstrap`), build ONLY `specs/`, `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `LEARNINGS.md`, `pixi.toml`/`pixi.lock`, `scripts/setup-system.sh`, and `.env.example`. Do NOT write `app/` or `src/` runtime code until after GitHub Sync.
3. **Reuse & Whole-Class Fixes:** Reuse existing adapters (`lib/adapters/*`) and shared helpers. When fixing a bug (`studio-bug-fixer`), `rg` sibling files and fix the entire bug class together, then add a regression test + `REVIEW.md` check.
4. **Anti-Slop Floor (Enforced on `prebuild`):** Zero `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `.skip`/`.only`, `throw new Error("not implemented")`, `// TODO:`, `// ... rest of`, private keys, personal `/home/...` paths, or invisible control characters.
5. **Three Strikes & Restore-Version Rules:** Halt after 3 consecutive identical failures and record root cause in `LEARNINGS.md`. After any **Restore version**, re-read `AGENTS.md` and `PROGRESS.md` immediately before acting.

## 3. AI Studio Container, Proxy & Security Invariants
- **Port & Proxy:** Server MUST listen on `3000` (`DEFAULT_APP_PORT=3000`). Behind Nginx `:8080`, `req.headers.host` resolves to `localhost:3000`—ALWAYS use `process.env.APP_URL` for OAuth `redirect_uri`, webhooks, and public links.
- **Secrets Vault:** Never expose private keys via `NEXT_PUBLIC_` or print secret values/prefixes/lengths. Declare empty placeholders in `.env.example` for **Settings -> Secrets**.
- **3P OAuth Iframe Safety:** Use `window.open(providerAuthUrl)` directly, set `HttpOnly; Secure; SameSite=None` (NEVER `Partitioned`), bind single-use `state` nonce cookie, and verify `Origin === new URL(process.env.APP_URL).origin` on mutations.
- **Environment Hygiene (`uid=0` Root):** Keep CLI/toolchain packages in `pixi.toml` + `pixi.lock` hydrated into `/tmp/studio-env` via `bash scripts/run-env.sh <cmd>`. Any Debian OS packages MUST go in `scripts/setup-system.sh` (non-interactive + `apt-get clean`) so recycled containers self-heal cleanly. Never commit `>50 MB` `.zip`/`.pixi` archives into Git.

## 4. Verification Before Done (`studio-claim-verifier`)
Unit tests passing alone is NOT done. Before updating `PROGRESS.md` or claiming done after final edit:
1. `node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`
2. `npx tsc --noEmit`, `npm run lint`, and `npm test`
3. Live `curl` probes (`200` + `400`/`403` + realistic/hostile inputs) & `/usr/local/bin/playwright-cli` (`1440px` + `390px`, `0` console errors)
4. MDM Self-Audit against files on disk, finishing with `Verified:` / `Not verified:` lines.
