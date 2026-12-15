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
1. **Hydrate Pixi & Lockfile (`/tmp/studio-env`):**
   - Update `pixi.toml` strictly from `SPEC.md` (keep binaries lean for `4 GiB RAM / 0B swap`).
   - Run `bash scripts/run-env.sh --sync-only` so Pixi installs into `/tmp/studio-env` (symlinked via `.pixi`, ignored by Git) and generates a tiny deterministic `pixi.lock` in the repo root.
   - NEVER zip or commit `.pixi/` or multi-MB binaries into Git (protects GitHub 100 MB limit and container RAM).
2. **Root OS Packages (When `SPEC.md` Requires Debian Libraries):**
   - Populate `scripts/setup-system.sh` using non-interactive `apt-get` (`DEBIAN_FRONTEND=noninteractive -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold"`) followed by `apt-get clean && rm -rf /var/lib/apt/lists/*`, and run it once to verify container compatibility.
3. **Scaffold Persistent Constitutional Docs:**
   - Update `AGENTS.md` (Project Snapshot, stack, port `3000`, `APP_URL`, OAuth rules) and mirror identically to `GEMINI.md`.
   - Tailor `REVIEW.md` with project-specific `Triggered by:` rules (`auth/`, `api/`, `db/`, `ui/`).
   - Declare placeholder secret variable names in `.env.example` (never raw keys) and initialize `PROGRESS.md` + `LEARNINGS.md`.
4. **Split `SPEC.md` into Vertical Feature Folders (`specs/`):**
   - Write `specs/00-architecture.md` (DB schema, shared TypeScript contracts, API envelopes, adapter map).
   - For each vertical slice `01..NN`, create `specs/0X-<slice>/SPEC.md` (disjoint `owned_paths`, verified OSS adapters, acceptance criteria) AND `specs/0X-<slice>/PROMPT.md` (Session `2..N` prompt carrying goal, scope, `checks-before-coding.mjs`, and verification commands).
   - Never separate `frontend/` vs `backend/` folders—every slice owns a complete end-to-end working capability.
5. **Gate & Stop Before App Coding:**
   - Run `node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs`.
   - STOP cleanly without touching `app/` or `src/` and instruct the user to **Push / Sync to GitHub** before opening Session 2.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let's skip `pixi.lock` and commit `.pixi` or a zip cache so Session 2 is instant" | Committing `.pixi` or large `.zip` archives hits GitHub 100 MB limits and eats 4 GiB tmpfs RAM; `pixi.lock` + `run-env.sh` restores prebuilt binaries into `/tmp` in seconds cleanly. |
| "I'll also start building Slice 01 right here in Session 1" | Mixing Session 1 bootstrap with feature coding fills context and skips fresh GitHub Sync checkpoints. Always stop at `specs/`. |

## Red Flags
- Touching `app/**` or `src/**` during Session 1 bootstrap
- Installing OS `apt-get` packages ad-hoc without recording them in `scripts/setup-system.sh` (disappears on container recycle!)
- Leaving `GEMINI.md` out of sync with `AGENTS.md`

## Verification
- [ ] `pixi.lock`, `AGENTS.md`, `GEMINI.md`, `REVIEW.md`, `PROGRESS.md`, `specs/00-architecture.md`, and `specs/01..NN-<slice>/{SPEC.md,PROMPT.md}` exist on disk
- [ ] `node scripts/floor-guard.mjs --all` and `node scripts/studio-gate.mjs` exited `0`
- [ ] Zero `app/` or `src/` files modified during Session 1; ready for **GitHub Sync**
