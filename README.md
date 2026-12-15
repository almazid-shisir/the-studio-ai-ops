# the-studio-ai-ops (v2 — MDM + Gemini Web + AI Studio Build Ecosystem)

Full-cycle AI-driven software engineering ecosystem combining **Gemini Web Pro** (`@intake-architect` → `@system-architect` ⇄ `@repo-scout` → Google Docs `SPEC.md`) with **Google AI Studio Build** (`7` MDM execution/verification `.gemini/skills/`, deterministic `prebuild` + `floor-guard.mjs` + `checks-before-coding.mjs` hooks, `/tmp/studio-env` Pixi lock hydration, `uid=0` root `setup-system.sh`, `playwright-cli` live verification, and `16 GiB` GitHub Actions CI).

👉 **[Read the complete step-by-step Bangla & Technical Workflow Guide (`WORKFLOW_GUIDE.md`)](WORKFLOW_GUIDE.md)**

---

## Architecture Overview

1. **Stage 1 — Gemini Web (`gemini-web-skills/dist/*.zip`):**
   - `intake-architect.zip`: Raw messy Bangla/English voice dump → clean Bangla mirror → `Yes` → structured English JSON Engineering Brief.
   - `system-architect.zip`: Critical failure-mode debate in Bangla + recursive `@repo-scout` prompts → `"ঠিক আছে এখন ফাইনাল"` → complete English `SPEC.md` in Google Docs + AI Studio `Custom instructions` + `Session 1 Launch Prompt`.
   - `repo-scout.zip` *(Gemini Spark)*: Zero-dependency Python 3.11 parallel OSS scout (`deps.dev`, `ecosyste.ms`, `npm`, `pypi`, `crates`, `osv.dev`, `raw.githubusercontent.com`) with zero license filtering.

2. **Stage 2 — AI Studio Session 1 (One-Line Public Bootstrap + `specs/` Split + GitHub Sync):**
   Inside any brand-new AI Studio `Next.js` or `React` app, inject the full harness non-destructively:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/almazid-shisir/the-studio-ai-ops/main/scripts/bootstrap.sh | bash
   ```
   Session 1 configures `pixi.toml` -> `pixi.lock` (`scripts/run-env.sh`), OS root packages (`scripts/setup-system.sh`), `AGENTS.md` + `GEMINI.md` parity, `REVIEW.md` triggers, `PROGRESS.md`, and vertical `specs/01..NN-<slice>/{SPEC.md,PROMPT.md}`, then stops before `app/`/`src/` for **GitHub Sync**.

3. **Stage 3 — AI Studio Session 2..N (Fresh GitHub-Imported Feature Builders):**
   - `.gemini/skills/`: `studio-bootstrap`, `studio-feature-builder`, `studio-bug-fixer`, `studio-ui-craft`, `studio-simplify`, `studio-code-review`, `studio-claim-verifier` (distilled from `anefzaoui/ai-rulebook` & `agent-prompt-book`).
   - **Mechanical Hooks:** `scripts/checks-before-coding.mjs` (`REVIEW.md` triggers), `scripts/floor-guard.mjs` (catch `@ts-ignore`, `.skip`, `// TODO:`, `# TODO:`, `// ... rest of`, private keys, `/home/...` leaks, Trojan-Source invisible control chars while allowing Bengali `ZWNJ`/`ZWJ`, `NEXT_PUBLIC_*`/`VITE_*`/`REACT_APP_*` secrets, `req.headers.host` redirects, `SameSite=None` + `Partitioned` cookies), `scripts/studio-gate.mjs`, and `package.json` `prebuild` + `ops:verify`.
   - **Cloud CI (`.github/workflows/ci.yml`):** Offloads full `16 GiB RAM` `npm run build`, typecheck, lint, tests, and gate verification on every GitHub Sync.

---

## Verification (This Harness Repo)
```bash
npm run ops:verify
python3 -m unittest discover -s gemini-web-skills/tests -p "test_*.py" -v
```
