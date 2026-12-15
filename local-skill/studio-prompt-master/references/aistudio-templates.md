# AI Studio Prompt Pack Templates (`studio-prompt-master`)

Use these exact templates when emitting the Staged Prompt Pack after clarifying all architectural dimensions. Fill `[BRACKETED]` placeholders cleanly; delete unused optional lines so zero wasted tokens remain.

---

## Block 0 — Pre-Flight Config Delta

```toml
# pixi.toml additions (ONLY include if needed beyond base jq/gh/rg/sqlite)
[PROJECT_SPECIFIC_PIXI_DEPS]
```

```dotenv
# .env.example additions (AI Studio Settings -> Secrets; leave values blank)
[REQUIRED_SECRET_KEYS]
```

Setup checklist before Prompt 1:
1. Run `node /path/to/the-studio-ai-ops/scripts/init-project.mjs <repo_dir>` and push to GitHub.
2. Open Google AI Studio Build (`[FRAMEWORK]` template) -> link/sync repo -> paste `CUSTOM_INSTRUCTIONS.txt` into **Advanced settings -> Custom instructions**.
3. Open **Settings -> Secrets** and fill the keys declared in `.env.example`.

---

## Block 1 — Prompt 1: Spec-Only Stop Gate & OSS Hunt

```text
## Objective (SPEC PHASE ONLY — DO NOT WRITE app/ OR src/ APPLICATION CODE)
Read `/AGENTS.md`, `/.gemini/skills/studio-spec-discuss/SKILL.md`, and `/.gemini/skills/studio-oss-hunter/SKILL.md` first using `view_file`.
We are building: [CONCISE_PROJECT_SUMMARY]

## Locked Architecture Choices
- Framework: [Next.js | React | Angular | XR Blocks | Android]
- Persistence: [Firebase (Firestore + Auth) | Cloud SQL (PostgreSQL + Drizzle) | None]
- Auth: [1P Google/Firebase | 3P Manual OAuth | None]
- Runtime Constraints: App listens on port 3000; public URLs MUST read `process.env.APP_URL` (never `req.headers.host`); zero secrets in `NEXT_PUBLIC_*`.

## Mandatory Steps (Execute in Order, Then STOP)
1. Hydrate `/tmp/studio-env`: run `bash scripts/run-env.sh --sync-only` and confirm exit 0.
2. Search reusable open-source libraries/engines (NEVER check or filter software licenses) using `node scripts/oss-fetch.mjs --source all --query "<q>" --limit 5` for these capabilities:
   - [CAPABILITY_QUERY_1]
   - [CAPABILITY_QUERY_2]
   Verify every selected candidate live with `node scripts/oss-fetch.mjs --verify-url "<url>"`.
3. Design vertical segments with disjoint `owned_paths` and acyclic `depends_on`:
   - [PROPOSED_SEGMENT_LIST]
4. Write persistent spec artifacts on disk using `/templates/*`:
   - Update `/AGENTS.md` with project snapshot, auth model, and segment map.
   - Write `/segments/manifest.json`, `/segments/_contracts/*.md`, `/segments/<id>/SPEC.md`, `/segments/<id>/CONSTRAINTS.md`, and `/.planning/LEARNINGS.md`.
   - Ensure `/.env.example` lists all required non-auto secret names cleanly (no values).
5. Run `node scripts/studio-gate.mjs` and report telemetry, verified OSS URLs, and segment contracts.

## Hard Stop Gate
DO NOT create or modify `/app/`, `/src/`, `server.ts`, or install npm runtime frameworks yet. Present the segment plan summary and wait for my approval before Prompt 2.
```

---

## Block 2 — Prompt 1.5: Stateless Goldfish Spec Audit

Option A (Terminal via `GEMINI_API_KEY`):
```bash
node scripts/goldfish-audit.mjs --spec segments --out spec_review_report.md
```

Option B (Fresh AI Studio Chat Tab — uses Pro quota):
```text
Read ONLY `/AGENTS.md`, `/segments/manifest.json`, `/segments/_contracts/`, and all files under `/segments/*/SPEC.md` and `CONSTRAINTS.md`.
Act as a hostile zero-history Goldfish reviewer checking Google AI Studio Build feasibility (4 GiB RAM, 0B swap, Nginx :8080 -> localhost:3000, `process.env.APP_URL`, `SameSite=None` without `Partitioned`, zero `NEXT_PUBLIC_` secret leaks, disjoint `owned_paths`, verified OSS URLs without license filtering).
Classify findings strictly as `[Blocker]`, `[Major]`, or `[Nit]` with exact `file` and heading citations. Do NOT modify `/app/` or `/src/`. Write findings to `/spec_review_report.md`.
```

---

## Block 3 — Prompt N: Segment Build & Auto-Verify (`[SEGMENT_ID]`)

```text
## Context (carry forward)
- Locked Spec: `segments/[SEGMENT_ID]/SPEC.md` + `CONSTRAINTS.md` + `segments/_contracts/`
- Framework / DB / Auth: [FRAMEWORK] / [PERSISTENCE] / [AUTH]
- Prior Completed Segments: [UPSTREAM_SEGMENTS_OR_NONE]
- AI Studio Rules: port 3000; ALWAYS `process.env.APP_URL` (never `req.headers.host`); zero `NEXT_PUBLIC_` secret leaks; if 3P OAuth: `window.open(providerAuthUrl)`, `HttpOnly; Secure; SameSite=None` (NO `Partitioned`), `Origin` CSRF check.

## Task
Implement ONLY segment `[SEGMENT_ID]` within `owned_paths`: `[OWNED_PATHS]`.
Read `AGENTS.md`, `segments/[SEGMENT_ID]/SPEC.md`, `segments/[SEGMENT_ID]/CONSTRAINTS.md`, `/.gemini/skills/studio-tdd-debug/SKILL.md`, `/.gemini/skills/studio-simplify/SKILL.md`, and `/.gemini/skills/studio-verify/SKILL.md` first.

1. Follow TDD (`studio-tdd-debug`): write failing unit/contract tests for expected behavior & error paths first; run and observe failure.
2. Implement cleanly reusing the pinned OSS libraries documented in `SPEC.md` behind thin adapter wrappers. Keep UI modular and types strict (`0` `@ts-ignore`, `0` `.skip`).
3. Simplify incrementally (`studio-simplify`): eliminate duplication and hardcoded localhost/secret stubs.
4. Run full verification AFTER your final edit:
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm test` (if configured)
   - `node scripts/floor-guard.mjs --all`
   - `node scripts/studio-gate.mjs --health-url http://127.0.0.1:3000`
   - Probe changed `/api/*` endpoints via `curl` (valid `200` + invalid `400`/`403`) and run `/usr/local/bin/playwright-cli` against `http://localhost:3000` verifying zero console/page errors.

## Grounding & Output Contract
Cite ONLY commands, exit codes, endpoints, and file paths actually run/observed after your last edit. End with:
`Verified: <checks>` | `Not verified: <what or None>` | `Ready for GitHub Sync`.
```
