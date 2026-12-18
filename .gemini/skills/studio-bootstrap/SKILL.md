---
name: studio-bootstrap
description: Session 1 workspace bootstrapper that hydrates pixi.toml into /tmp/studio-env (pixi.lock), runs declarative root OS setup (setup-system.sh), splits SPEC.md into vertical specs/ folders with per-slice PROMPT.md, writes AGENTS.md/REVIEW.md/PROGRESS.md, and halts for GitHub Sync. Use when initializing a new project from Gemini Docs SPEC.md before application coding starts.
---

# Studio Bootstrap (Session 1 Harness & Spec Folder Initializer)

## Overview
Converts a finalized `SPEC.md` (exported from Gemini Web `@system-architect`) into a deterministic, multi-session execution workspace inside `/app/applet/` **without writing application code yet**. Leverages AI Studio container `uid=0` root access cleanly via declarative scripts while keeping `/app/applet/` lean for GitHub Sync.

## When to Use
- At the very start of **AI Studio Session 1** immediately after attaching or reading `SPEC.md`
- After installing the `the-studio-ai-ops` harness via `scripts/bootstrap.sh` or `init-project.mjs`
- **Do NOT use** to implement `app/` or `src/` runtime features—halt after `PROGRESS.md` and `specs/` are ready for GitHub Sync.

## Workflow
1. **Persist Attached `SPEC.md` & Verify Harness Injection:**
   - Ensure `SPEC.md` exists on workspace disk (if user attached/pasted it in chat without saving to disk, write it to `SPEC.md` cleanly first).
2. **Hydrate Pixi & Lockfile (`/tmp/studio-env`):**
   - Update `pixi.toml` strictly from `SPEC.md` (keep binaries lean for `4 GiB RAM / 0B swap`).
   - Run `bash scripts/run-env.sh --sync-only` (or `bash scripts/run-env.sh --update-lock --sync-only` whenever updating `pixi.toml` after `pixi.lock` exists) so Pixi installs into `/tmp/studio-env`, cleans `/tmp/studio-env/cache`, and generates a compact `pixi.lock` in the repo root.
   - NEVER zip or commit `.pixi/` or multi-MB binaries into Git (protects GitHub 100 MB limit and container RAM).
3. **Root OS Packages, Vite Port & Test/Lint Runner Setup:**
   - If `SPEC.md` requires Debian libraries, add them to `scripts/setup-system.sh` (non-interactive + `apt-get clean`) and run `bash scripts/setup-system.sh`.
   - For React/Vite apps, **MERGE** (do NOT overwrite) `vite.config.*`: preserve AI Studio's `copy-unbundled-src-assets` plugin, `server.hmr: process.env.DISABLE_HMR !== 'true'`, `server.watch: process.env.DISABLE_HMR === 'true' ? null : {}`, and the starter `"dev": "vite --port=3000 --host=0.0.0.0"` script. For Next.js apps using Server Actions, note `serverActions.allowedOrigins` from `APP_URL` host.
   - Install `vitest` (and `eslint` if missing) as `devDependency` and configure `"test": "vitest run --passWithNoTests --maxWorkers=1"`. **Preserve starter `"lint": "tsc --noEmit"`**—when adding ESLint, set `"lint": "tsc --noEmit && eslint ."` (never drop `tsc --noEmit`). Create/update non-interactive ESLint config (`.eslintrc.json` or `eslint.config.*`) ignoring `.gemini/**`, `scripts/**`, and `.pixi/**`. If the starter ships `bun.lock` / `bun.lockb`, keep it committed (AI Studio uses `bun` natively and `.github/workflows/ci.yml` detects it automatically).
   - If `SPEC.md` uses `Cloud SQL (Postgres + Drizzle)`, install `@electric-sql/pglite` as a devDependency for throwaway local tests and uncomment BOTH `services: postgres:` AND `DATABASE_URL` inside `.github/workflows/ci.yml`.
4. **Scaffold Persistent Constitutional Docs:**
   - Update `AGENTS.md` (Project Snapshot, stack, port `3000`, `APP_URL`, fail-closed `Origin` rule, `window.open('/api/auth/start')` OAuth fallback) and run `node scripts/studio-gate.mjs --sync-rules` to sync `GEMINI.md`.
   - Tailor `REVIEW.md` with project-specific `Triggered by:` rules (`app/api/**`, `lib/db/**`, `components/**`).
   - Declare placeholder secret variable names in `.env.example` (never raw keys) and initialize `PROGRESS.md` (setting `00-arch` to `DONE` once `specs/00-architecture.md` is written) + `LEARNINGS.md`.
5. **Split `SPEC.md` into Vertical Feature Folders (`specs/`):**
   - Write `specs/00-architecture.md` (DB schema, shared TypeScript contracts, API envelopes, adapter map, disjoint ownership matrix).
   - For each vertical slice `01..NN`, create `specs/0X-<slice>/SPEC.md` (required YAML frontmatter with unique `id`, `depends_on`, non-empty disjoint `owned_paths`, `verify_url`, verified OSS adapters, acceptance criteria) AND `specs/0X-<slice>/PROMPT.md` matching `templates/PROMPT.template.md` verbatim.
   - Never separate `frontend/` vs `backend/` folders—every slice owns a complete end-to-end working capability.
6. **Gate & Stop Before App Coding:**
   - Run `node scripts/floor-guard.mjs --all`, `node scripts/studio-gate.mjs`, and smoke `npm run lint --if-present && npm test`.
   - STOP cleanly without touching `app/` or `src/` runtime feature files, instruct the user to populate non-empty keys from `.env.example` into **Settings -> Secrets**, and trigger **Push / Sync to GitHub** before opening Session 2.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let's skip `pixi.lock` and commit `.pixi` or a zip cache so Session 2 is instant" | Committing `.pixi` or large `.zip` archives hits GitHub 100 MB limits and eats 4 GiB tmpfs RAM; `pixi.lock` + `run-env.sh` restores prebuilt binaries into `/tmp` in seconds cleanly. |
| "I'll also start building Slice 01 right here in Session 1" | Mixing Session 1 bootstrap with feature coding fills context and skips fresh GitHub Sync checkpoints. Always stop at `specs/`. |

## Red Flags
- Touching `app/**` or `src/**` during Session 1 bootstrap
- Installing OS `apt-get` packages ad-hoc without recording them in `scripts/setup-system.sh` (disappears on container recycle!)
- Leaving `GEMINI.md` out of sync with `AGENTS.md`
- Overwriting `vite.config.*` and removing `copy-unbundled-src-assets` or `DISABLE_HMR` `hmr`/`watch` guards
- Dropping starter `tsc --noEmit` from `"lint"` or touching platform ports `:8080`/`:8000`, `/etc/nginx/`, `/app/start.sh`, or `__SECURE-aistudio_*` cookies

## Verification
- [ ] `pixi.lock`, `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `specs/00-architecture.md`, and `specs/01..NN-<slice>/{SPEC.md,PROMPT.md}` exist on disk
- [ ] `node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs` exited `0`
- [ ] Zero `app/` or `src/` files modified during Session 1; ready for **GitHub Sync**
