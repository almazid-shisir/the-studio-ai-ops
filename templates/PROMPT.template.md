# Execution Prompt — Slice 0X: [SLICE_NAME]

Use inside AI Studio Build **Plan Mode -> Execute**.

## Context & Scope (MDM Brief)
- Architecture Contract: `specs/00-architecture.md`
- Slice Spec: `specs/0X-<slice>/SPEC.md`
- Allowed `owned_paths`: `[EXACT_PATHS]` (do NOT modify unrelated slices)
- Explicit Non-Goals: `[NON_GOALS]`
- Verify Health URL: `[VERIFY_URL]` (e.g., `http://127.0.0.1:3000/api/health` or `http://127.0.0.1:3000`)
- Runtime Rules: Port `3000`; `process.env.APP_URL` only (NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`); zero `NEXT_PUBLIC_`/`VITE_`/`REACT_APP_` secrets; 3P OAuth via `window.open('/api/auth/start')` + `HttpOnly; Secure; SameSite=None` (NO `Partitioned`; plain-HTTP non-prod loopback uses `SameSite=Lax` without `Secure`) + exact `APP_URL` `targetOrigin`/`event.origin` `postMessage` & in-memory token fallback; fail-closed production `APP_URL` + reject missing/`'null'` `Origin` (`403`).

## Mandatory Execution Order
### Phase 1 — Read-Only Plan Mode (Wait for User Approval First)
1. Read `AGENTS.md`, `PROGRESS.md`, `.gemini/skills/studio-feature-builder/SKILL.md` (plus `studio-ui-craft/SKILL.md` if UI touched), `specs/00-architecture.md`, and `specs/0X-<slice>/SPEC.md`. Restate goal, `owned_paths`, and constraints concisely.
2. Run read-only `node scripts/checks-before-coding.mjs [OWNED_PATHS]` to load triggered `REVIEW.md` gates, then inspect existing helpers read-only (`Chesterton's Fence`).
3. Present concrete file-by-file change plan, OSS adapter plan (`lib/adapters/*`), and TDD test plan, then WAIT for user approval (`Start coding`). Do NOT edit code or run mutating shell commands before approval.

### Phase 2 — Execute After Approval
4. Hydrate environment first: `bash scripts/run-env.sh --sync-only` (use `--update-lock --sync-only` if `pixi.toml` changed; run `bash scripts/setup-system.sh` if container restarted with OS packages listed).
5. Write failing tests first (TDD `RED`) covering happy paths, `400`/`403` errors (wrong/missing/`'null'` `Origin`), and realistic hostile inputs (`&`, query params, non-ASCII/Bangla, empty payloads) using isolated throwaway dirs or `@electric-sql/pglite` (Cloud SQL, `--maxWorkers=1`). Implement one file at a time behind thin OSS adapters inside `owned_paths` until tests pass (`GREEN`). On 3 identical check failures, halt and log in `LEARNINGS.md`.
6. Simplify cleanly (`studio-simplify`), run `studio-ui-craft` if UI changed, and execute `studio-code-review`.
7. Execute `studio-claim-verifier` AFTER your final edit (never run `npm run build` concurrently while `:3000` dev server is running):
   - Start `:3000` cleanly if not listening and trap cleanup:
     ```bash
     DEV_PGID=""
     cleanup() { /usr/local/bin/playwright-cli close >/dev/null 2>&1 || true; if [ -n "$DEV_PGID" ]; then kill -- "-$DEV_PGID" 2>/dev/null || true; fi; }
     trap cleanup EXIT
     if ! curl -sS -m 2 -o /dev/null http://127.0.0.1:3000; then
       setsid bash -c 'PORT=3000 npm run dev' >/tmp/dev.log 2>&1 &
       DEV_PGID=$!
       for _ in $(seq 1 30); do curl -sS -m 1 -o /dev/null http://127.0.0.1:3000 && break; sleep 1; done
     fi
     ```
   - `npm run ops:verify` (`floor-guard`, `studio-gate`, `lint`, `test`) and `npx tsc --noEmit` (if TS present)
   - `node scripts/studio-gate.mjs --health-url "[VERIFY_URL]"`
   - Live `curl` (`200` + `-H "Origin: http://127.0.0.1:3000"` for non-prod mutations + `403` on bad/missing/`null` `Origin` + hostile inputs) & `/usr/local/bin/playwright-cli` on `http://localhost:3000` (`open`, `resize 1440 900`, `resize 390 844`, `console`, `close` — `0` console errors)
   - MDM Self-Audit against disk files, update `PROGRESS.md` -> `DONE`, and end with `Verified:` / `Not verified:` + **GitHub Sync** (which runs full `npm run build` + `postgres:16` in `16 GiB` CI).
