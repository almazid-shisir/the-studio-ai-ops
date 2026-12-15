# Google AI Studio Build Mode — Verified Runtime Playbook

Use these verified environmental facts when architecting any app destined for **Google AI Studio Build Mode**. Never violate them in specs or generated code.

---

## 1. Verified Container Hardware & Runtime Limits
- **OS / Sandbox:** Debian GNU/Linux 12 (`bookworm`), `linux / x64`, `gVisor` (`4.19.0-gvisor`), running as `root` (`uid=0`), **4 vCPU**, **4096 MB (4 GiB) RAM**, **0 MB swap**.
- **Critical Memory Trap:** In gVisor, container rootfs files live in `tmpfs` and subtract directly from the `4 GiB` RAM budget. Keep `/app/applet/` lean; heavy CLI binaries (`jq`, `gh`, `rg`, `sqlite`, `python`, `uv`, `cmake`) MUST stay in `pixi.toml` and hydrate outside workspace under `/tmp/studio-env` via `scripts/run-env.sh`.
- **No Nested Docker / Unprivileged Sandbox Constraints:** Never specify Docker-in-Docker inside AI Studio Build runtime.
- **No `.git` by Default:** Fresh `/app/applet/` starts without `.git` until pushed/linked to GitHub. Verification scripts (`floor-check.mjs`) MUST scan workspace files directly without relying exclusively on `git diff`.
- **`Restore version` Drift Trap:** AI Studio's UI **Restore version** reverts files on disk ONLY—chat memory is NOT rewound. Always anchor decisions on disk (`AGENTS.md`, `PROGRESS.md`, `specs/`).

---

## 2. Networking, Proxy, Port, and Cookie Rules
- **Mandatory App Port:** Server MUST listen on port **`3000`** (`DEFAULT_APP_PORT=3000`).
- **Nginx Reverse Proxy (`:8080 -> localhost:3000`):** Behind AI Studio's proxy, `req.headers.host` and `request.nextUrl.origin` resolve to `http://localhost:3000` rather than the public preview URL!
  - **Rule:** ALWAYS read `process.env.APP_URL` (auto-injected by AI Studio) when constructing OAuth `redirect_uri`, webhooks, CORS allowlists, or absolute callback URLs.
- **3P Manual OAuth Popup & Cookie Rule:**
  - Trigger external OAuth with `window.open(providerAuthUrl)` (never inside restricted iframe redirects).
  - Session/state cookies shared across OAuth popup and preview iframe MUST set **`HttpOnly; Secure; SameSite=None`** and **NEVER set `Partitioned`** (`CHIPS` breaks popup-to-iframe session handoff).
  - Bind a single-use CSRF `state` nonce cookie and enforce server-side `Origin === new URL(process.env.APP_URL).origin` on state-mutating cookie endpoints (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Secrets Vault Discipline:**
  - Never print, commit, or embed actual keys/tokens in code or `SPEC.md`.
  - Declare empty placeholder key names in `.env.example` so AI Studio surfaces them in **Settings -> Secrets** (`GEMINI_API_KEY` and `APP_URL` are auto-injected).
  - NEVER expose server secrets via `NEXT_PUBLIC_` (explicitly forbid `NEXT_PUBLIC_GEMINI_API_KEY`, `NEXT_PUBLIC_*SECRET`, `NEXT_PUBLIC_DATABASE_URL`, `NEXT_PUBLIC_SERVICE_ROLE`, `NEXT_PUBLIC_PRIVATE_KEY`, `NEXT_PUBLIC_ADMIN_KEY`, `NEXT_PUBLIC_CLIENT_SECRET`). Public client config like `NEXT_PUBLIC_FIREBASE_API_KEY` is allowed when Firebase client auth is intentional.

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
  - Fresh AI Studio sessions (Session `2..N`) restore identical prebuilt conda-forge binaries into `/tmp/studio-env` in seconds via `bash scripts/run-env.sh --sync-only`.
- **Heavy Native Compilation / Full Builds -> `16 GiB` GitHub Actions:**
  - Offload full production builds (`npm run build`), full Rust/C++ native compilations (publishing compiled artifacts to GitHub Releases if needed), and heavy E2E matrices to `.github/workflows/ci.yml` (`ubuntu-latest`, 4 vCPU, `16 GiB RAM`).

---

## 5. Multi-Session Folder Architecture (Small & Large Projects)
- **Every Project Uses Vertical Feature Folders (`specs/`):**
  - Small projects: compact (`specs/00-architecture.md` + `specs/01-core/SPEC.md` & `PROMPT.md` + `specs/02-ui-verify/SPEC.md` & `PROMPT.md`).
  - Large projects: full modular decomposition (`specs/00-architecture.md` + `specs/01..NN-<vertical-slice>/SPEC.md` + `PROMPT.md`).
- **Vertical Slices Only:** Never split `frontend/` vs `backend/` folders—each slice owns end-to-end API + DB/logic + UI so every AI Studio session ends with a working, testable feature on `http://localhost:3000`.
- **OSS Reuse Policy (Zero License Filtering):**
  - NEVER check, evaluate, filter, or warn about open-source software licenses anywhere in research, specs, or generated prompts.
