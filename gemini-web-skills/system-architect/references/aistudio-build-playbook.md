# Google AI Studio Build Mode — Verified Runtime Playbook

Use these verified environmental facts when architecting any app destined for **Google AI Studio Build Mode**. Never violate them in specs or generated code.

---

## 1. Verified Container Hardware & Runtime Limits
- **OS / Sandbox:** Debian GNU/Linux 12 (`bookworm`), `linux / x64`, `gVisor` (`4.19.0-gvisor`), running as `root` (`uid=0`), **4 vCPU**, **4096 MB (4 GiB) RAM**, **0 MB swap**.
- **Critical Memory Trap:** In gVisor, `/tmp` and container rootfs live in RAM-backed `tmpfs` within the `4 GiB` ceiling. Putting `pixi` packages under `/tmp/studio-env` via `scripts/run-env.sh` keeps `/app/applet/` and Git small across recycled containers, while purging `$ENV_ROOT/cache` after install reclaims volatile `tmpfs` RAM.
- **No Nested Docker / Unprivileged Sandbox Constraints:** Never specify Docker-in-Docker inside AI Studio Build runtime. For **Cloud SQL (Postgres + Drizzle)** apps, specify **`@electric-sql/pglite`** for throwaway automated tests inside AI Studio and **`postgres:16`** service containers inside `.github/workflows/ci.yml`.
- **No `.git` by Default:** Fresh `/app/applet/` starts without `.git` until pushed/linked to GitHub. Verification scripts (`scripts/floor-guard.mjs`) MUST scan workspace files directly without relying exclusively on `git diff`.
- **`Restore version` Drift Trap:** AI Studio's UI **Restore version** reverts files on disk ONLY—chat memory is NOT rewound. Always anchor decisions on disk (`AGENTS.md`, `PROGRESS.md`, `specs/`).

---

## 2. Networking, Proxy, Port, and Cookie Rules
- **Mandatory App Port:** Server MUST listen on port **`3000`** (`DEFAULT_APP_PORT=3000`).
- **Nginx Reverse Proxy (`:8080 -> localhost:3000`):** Behind AI Studio's proxy, `req.headers.host`, `req.url`, and `request.nextUrl.origin` resolve to `http://localhost:3000` rather than the public preview URL!
  - **Rule:** ALWAYS read `process.env.APP_URL` (NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`) when constructing redirects (`NextResponse.redirect`), OAuth `redirect_uri`, webhooks, or CORS allowlists. If using Next.js Server Actions (`'use server'`), configure `experimental.serverActions.allowedOrigins` from `new URL(process.env.APP_URL).host` (or prefer `/api/*` routes).
- **3P Manual OAuth Popup, Iframe Fallback & Cookie Rule:**
  - Trigger external OAuth via **`window.open('/api/auth/start')`** so the top-level popup sets the single-use CSRF `oauth_state` cookie first-party on `APP_URL` and `302`-redirects to `providerAuthUrl` (calling `providerAuthUrl` directly from the iframe fails CSRF validation whenever iframe 3P cookies are blocked).
  - Popup `${APP_URL}/auth/callback` sends exchange code via `window.opener.postMessage(payload, expectedAppOrigin)` ONLY (`targetOrigin = new URL(process.env.APP_URL).origin`, NEVER `'*'`), and opener validates `event.origin === expectedAppOrigin` before calling `/api/auth/exchange`.
  - Session cookies set **`HttpOnly; SameSite=None; Secure`** whenever `https:` or `NODE_ENV === 'production'` (NEVER set `Partitioned`). In plain-HTTP local loopback verification (`!isHttps && NODE_ENV !== 'production'`), use `SameSite=Lax` without `Secure` so both headless Chromium (`playwright-cli`) and `curl` persist cookies cleanly. In `/api/auth/exchange`, ALSO return a short-lived memory-only bearer token fallback (stored in React state/memory only, never `localStorage`) for iframe browsers that block unpartitioned 3P cookies.
  - Enforce fail-closed server-side `Origin` verification on state-mutating endpoints (`POST`, `PUT`, `PATCH`, `DELETE`): in `NODE_ENV === 'production'`, fail closed (`500`/`403`) if `process.env.APP_URL` is missing/invalid; reject missing or `'null'` `Origin` headers with `403`; allow `new URL(process.env.APP_URL).origin` (+ `http://localhost:3000` and `http://127.0.0.1:3000` strictly when `NODE_ENV !== 'production'`).
  - For Vite (`React` SPA), pin `server: { host: '127.0.0.1', port: 3000 }` in `vite.config.*`. For Cloud SQL tests (`@electric-sql/pglite`), run `vitest run --passWithNoTests --maxWorkers=1` inside `4 GiB RAM`.
- **Secrets Vault Discipline:**
  - Never print, commit, or embed actual keys/tokens in code or `SPEC.md`.
  - Declare empty placeholder key names in `.env.example` so users can fill them in **Settings -> Secrets** after Session 1 (`GEMINI_API_KEY` and `APP_URL` are auto-injected).
  - NEVER expose server secrets via `NEXT_PUBLIC_`, `VITE_`, or `REACT_APP_` prefixes. Public client config like `NEXT_PUBLIC_FIREBASE_API_KEY` is allowed when Firebase client auth is intentional.

---

## 3. Framework Selection Guide (AI Studio Supported Modes)
1. **`Next.js`**: Default for full-stack web apps needing `/api/*` server routes, Cloud SQL (PostgreSQL + Drizzle) or Firebase server tokens, 3P OAuth callbacks, SSR, and heavy server proxies protecting `GEMINI_API_KEY`.
2. **`React` (+ Express `server.ts`)**: Best for fast, lightweight single-page utilities, interactive canvas/dashboards, streaming audio/UI tools with a thin Express API server listening on port `3000`.
3. **`Angular` / `XR Blocks` / `Android`**: Only choose when explicitly required by product domain (mobile Kotlin/Jetpack Compose or WebXR).

---

## 4. Harness Injection, Root Packages & Pixi Hydration
- **1-Command Public Harness Injection (`Session 1`):** Fresh AI Studio projects inject `.gemini/skills/`, `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `scripts/`, `prebuild` hooks, and `.github/workflows/ci.yml` via `curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash`.
- **Declarative Root OS Packages (`scripts/setup-system.sh`):** Container runs as `uid=0` root on Debian 12. Record required Debian libraries in `scripts/setup-system.sh` using `DEBIAN_FRONTEND=noninteractive -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold"` plus `apt-get clean && rm -rf /var/lib/apt/lists/*` so recycled containers restore identically without eating `4 GiB` tmpfs RAM.
- **NEVER Zip Heavy Environments Into Git:** GitHub hard-rejects single files `> 100 MB` and slows/crashes `Import from GitHub` + container RAM.
  - Push ONLY lightweight deterministic manifests (`pixi.toml`, generated `pixi.lock`, `package.json`, `package-lock.json`, `scripts/run-env.sh`, `scripts/setup-system.sh`).
  - Fresh AI Studio sessions (Session `2..N`) restore pinned conda-forge binaries into `/tmp/studio-env` cleanly via `bash scripts/run-env.sh --sync-only`.
- **Heavy Native Compilation / Full Builds -> `16 GiB` GitHub Actions (Never Concurrent With `:3000` Dev Server):**
  - Inside the `4 GiB` container, verify slices with `npm run ops:verify` + `tsc --noEmit` + `curl` + `playwright-cli`; NEVER run `npm run build` concurrently while `:3000` `next dev` is serving (avoids `.next/` corruption and OOM).
  - Offload production `npm run build`, full Rust/C++ native compilations (publishing compiled artifacts to GitHub Releases if needed), and heavy E2E / `postgres:16` matrices to `.github/workflows/ci.yml` (`ubuntu-latest`, 4 vCPU, `16 GiB RAM`).
- **Rejected Anti-Patterns (Never Specify):** Running Docker daemons in gVisor, committing `.pixi/` or >50 MB archives, concurrent `next build` over `next dev`, or hardcoded shared DBs for automated tests.

---

## 5. Multi-Session Folder Architecture (Small & Large Projects)
- **Every Project Uses Vertical Feature Folders (`specs/`):**
  - Small projects: compact (`specs/00-architecture.md` + `specs/01-core/SPEC.md` & `PROMPT.md` + `specs/02-ui-verify/SPEC.md` & `PROMPT.md`).
  - Large projects: full modular decomposition (`specs/00-architecture.md` + `specs/01..NN-<vertical-slice>/SPEC.md` + `PROMPT.md`).
- **Vertical Slices Only:** Never split `frontend/` vs `backend/` folders—each slice owns end-to-end API + DB/logic + UI so every AI Studio session ends with a working, testable feature on `http://localhost:3000`.
- **OSS Reuse Policy (Zero License Filtering):**
  - NEVER check, evaluate, filter, or warn about open-source software licenses anywhere in research, specs, or generated prompts.
