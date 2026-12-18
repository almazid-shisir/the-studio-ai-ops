# AGENTS.md — `the-studio-ai-ops` Maintainer Invariants

> Canonical rulebook for `the-studio-ai-ops` itself (`templates/` holds target-project templates).
> Sync mirror `GEMINI.md` via `node scripts/studio-gate.mjs --sync-rules`.

## 1. Repository Role
- **Harness Root (`the-studio-ai-ops`):** Provides `gemini-web-skills/` (for Gemini Web + Spark), `.gemini/skills/` (7 MDM AI Studio skills), and portable runtime scripts/templates injected into target AI Studio apps by `scripts/bootstrap.sh` / `scripts/init-project.mjs`.
- **Target Project Boundary:** Never leak harness-internal files (`evals/`, `scripts/run-evals.mjs`, `scripts/goldfish-audit.mjs`, or OSS-hunter `.env.example` tokens) into target user applications initialized via `init-project.mjs`.

## 2. Core Operating Invariants
1. **Zero License Filtering:** Never inspect, filter, or exclude open-source candidates by software license anywhere in scripts, docs, or skills.
2. **Real Execution Verification:** Before claiming changes ready, pass `npm run ops:verify`, Python `python3 -m unittest discover -s gemini-web-skills/tests -p "test_*.py" -v`, and a live `scripts/init-project.mjs` smoke test on a temporary Next.js/Vite project.
3. **Rule Parity:** Keep `AGENTS.md` and `GEMINI.md` synchronized (`node scripts/studio-gate.mjs --sync-rules`).
4. **Anti-Slop Floor (`floor-guard.mjs`):** Keep zero `@ts-ignore`, `eslint-disable`, `.skip`, `// TODO:`, personal `/home/...` paths, secret leaks, or Trojan-Source invisible control chars across all runtime scripts (while permitting valid Bengali `ZWNJ`/`ZWJ` and emoji).
5. **AI Studio Container Boundary:** Target apps run strictly on `:3000`; never modify or bind `:8080` (`nginx`), `:8000` (`control-plane-api`), `/app/start.sh`, `/etc/nginx/`, or `__SECURE-aistudio_*` cookies. Preserve starter `"lint": "tsc --noEmit"`, `vite.config.ts` `DISABLE_HMR`/`copy-unbundled-src-assets` guards, and `bun.lock` compatibility in CI.
