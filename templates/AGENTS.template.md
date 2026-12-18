# AGENTS.md — AI Studio Build Operating Invariants

> Canonical rulebook loaded at task start (use `node scripts/studio-gate.mjs --sync-rules` whenever `GEMINI.md` mirror exists).

## 1. Project Snapshot
- **Project Name:** `[Set during studio-bootstrap]`
- **AI Studio Framework:** `Next.js` | `React (Vite)` | `Angular` | `XR Blocks` | `Android`
- **Persistence:** `Firebase (Firestore + Auth)` | `Cloud SQL (Postgres + Drizzle)` | `None`
- **Auth Model:** `1P Google/Firebase (in-memory token)` | `3P Manual OAuth (popup + APP_URL)` | `None`
- **Test Harness:** `vitest run --passWithNoTests --maxWorkers=1` (plus `@electric-sql/pglite` locally + `postgres:16` in CI if Cloud SQL)
- **Compute Split:** `4 GiB / 0B swap` AI Studio (`localhost:3000`, `playwright-cli`) + `/tmp/studio-env` (`pixi.lock`) + `16 GiB` GitHub Actions

## 2. MDM Engineering Work Rules (Non-Negotiable)
1. **Restate -> Inspect Read-Only -> Checks -> Plan -> Approve -> Execute:** Read `AGENTS.md`, `PROGRESS.md`, `specs/00-architecture.md`, and run `node scripts/checks-before-coding.mjs <owned_paths>` BEFORE editing code. Do NOT run mutating shell commands or edits until Plan approval. Edit one logical file at a time; never one-shot entire subsystems.
2. **Bootstrap Stop Gate:** During Session 1 (`studio-bootstrap`), build/update ONLY `SPEC.md`, `specs/` (`00-architecture.md` + `01-*/{SPEC,PROMPT}.md`), `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `LEARNINGS.md`, `pixi.toml`/`pixi.lock`, `scripts/setup-system.sh`, `package.json`/`package-lock.json` + ESLint/`vite.config.*` config (ignoring `.gemini/**`, `scripts/**`, `.pixi/**`), `.github/workflows/ci.yml`, and `.env.example`. Do NOT write app feature code under `app/` or `src/` until after GitHub Sync.
3. **Reuse & Whole-Class Fixes:** Reuse existing adapters (`lib/adapters/*`) and shared helpers. When fixing a bug (`studio-bug-fixer`), `rg` sibling files and fix the entire bug class together, then add a regression test + `REVIEW.md` check.
4. **Anti-Slop Floor (Enforced on `prebuild`):** Zero `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `.skip`/`.only`, `throw new Error("not implemented")`, `raise NotImplementedError`, `// TODO:`, `# TODO:` in Python, `/* TODO */`, `// ... rest of`, private keys, personal `/home/...` paths, `NextResponse.redirect(new URL(..., req.url))`, or forbidden Trojan-Source invisible control characters (valid Bengali `ZWNJ`/`ZWJ` and emoji are permitted).
5. **Three Strikes & Restore-Version Rules:** Halt after 3 consecutive identical failures and record root cause in `LEARNINGS.md`. After any **Restore version**, re-read `AGENTS.md` and `PROGRESS.md` immediately before acting.

## 3. AI Studio Container, Proxy & Security Invariants
- **Port & Proxy:** Server MUST listen on `3000` (`DEFAULT_APP_PORT=3000`; keep AI Studio's `vite --port=3000 --host=0.0.0.0` dev script intact and, when editing `vite.config.*`, MERGE settings without removing `copy-unbundled-src-assets`, `server.hmr: process.env.DISABLE_HMR !== 'true'`, or `server.watch: process.env.DISABLE_HMR === 'true' ? null : {}`). Behind Nginx `:8080`, `req.headers.host` and `req.url` resolve to `localhost:3000`—ALWAYS build redirects and OAuth `redirect_uri` from `process.env.APP_URL` (NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`). Configure `experimental.serverActions.allowedOrigins` from `APP_URL` host if using Next.js Server Actions.
- **Platform Boundary:** Ports `:8080` (`nginx`) and `:8000` (`control-plane-api`), `/app/start.sh`, `/etc/nginx/`, and `__SECURE-aistudio_*` auth cookies are platform-owned—NEVER modify, bind, spoof, or depend on them inside app code.
- **Lint & Lockfile:** Preserve starter `"lint": "tsc --noEmit"` (if adding ESLint, use `"lint": "tsc --noEmit && eslint ."`). AI Studio starters may ship `bun.lock` (`bun run build`/`bun run lint`); keep CI lockfile-aware (`bun.lock` -> `bun install --frozen-lockfile`).
- **Secrets Vault:** Never expose private keys via `NEXT_PUBLIC_*`, `VITE_*`, or `REACT_APP_*` or print secret values/prefixes/lengths. Declare empty placeholders in `.env.example` BEFORE filling **Settings -> Secrets**.
- **3P OAuth Iframe & Fail-Closed CSRF Origin Rule:** Open OAuth via `window.open('/api/auth/start')` so the top-level popup sets `oauth_state` cookie first-party on `APP_URL` before 302-redirecting to `providerAuthUrl`. Popup callback posts code via `window.opener.postMessage(..., expectedAppOrigin)` with strict `event.origin === expectedAppOrigin` verification; `/api/auth/exchange` sets `HttpOnly; SameSite=None; Secure` (NO `Partitioned`; for plain-HTTP non-prod loopback tests use `SameSite=Lax` without `Secure`) AND returns a short-lived memory-only bearer token fallback if iframe cookies are blocked. On mutating routes, fail closed in production if `APP_URL` is missing/invalid; reject missing or `'null'` `Origin` with `403`; allow `new URL(process.env.APP_URL).origin` (+ `http://localhost:3000` and `http://127.0.0.1:3000` strictly when `NODE_ENV !== 'production'`).
- **4 GiB RAM & Environment Hygiene (`uid=0` Root):** Keep CLI/toolchain packages in `pixi.toml` + `pixi.lock` hydrated into `/tmp/studio-env` via `bash scripts/run-env.sh <cmd>` (pass `--update-lock --sync-only` after editing `pixi.toml`). Never run `npm run build` inside the `4 GiB` container while `next dev` / `:3000` is running (`npm run build` runs in `16 GiB` GitHub CI). Put Debian/Ubuntu OS packages in `scripts/setup-system.sh` (non-interactive + `apt-get clean`). Never commit `.pixi/` or `>50 MB` archives into Git.

## 4. Verification Before Done (`studio-claim-verifier`)
Unit tests passing alone is NOT done. Before updating `PROGRESS.md` or claiming done after final edit:
1. `node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs --health-url "<slice_verify_url>"`
2. `npx tsc --noEmit`, `npm run lint --if-present`, and `npm test` (using isolated throwaway temp dirs or `@electric-sql/pglite` `--maxWorkers=1`)
3. Probe `:3000` cleanly first (reuse if running, otherwise start in process group with `curl` readiness wait + `trap` cleanup), run live `curl` probes (`200` + `-H "Origin: http://127.0.0.1:3000"` + `403` wrong/missing/`null` `Origin` + realistic/hostile inputs) & `/usr/local/bin/playwright-cli` on `http://localhost:3000` (`1440px` + `390px`, `0` console errors)
4. MDM Self-Audit against files on disk, finishing with `Verified:` / `Not verified:` lines.
