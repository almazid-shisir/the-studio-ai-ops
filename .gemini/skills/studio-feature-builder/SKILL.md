---
name: studio-feature-builder
description: Builds one planned vertical feature slice using MDM work rules (Restate, Inspect read-only, checks-before-coding, Plan, Approve, Small Chunks one file at a time) inside the slice's owned_paths. Use when implementing a feature slice in Session 2..N from specs/0X-<slice>/PROMPT.md.
---

# Studio Feature Builder (MDM Small-Chunk Execution Engine)

## Overview
Implements one vertical feature slice (`specs/0X-<slice>/`) at production quality by combining AI Rulebook's `Work Rules` (`Inspect -> Plan -> Small Chunks`), `checks-before-coding` early risk injection, strict library reuse behind thin adapters, and reversible edits.

## When to Use
- Executing any `specs/0X-<slice>/SPEC.md` & `PROMPT.md` inside a fresh GitHub-imported AI Studio session
- Adding a planned endpoint, DB schema/adapter, or multi-file workflow module
- **Do NOT use** to fix a reported runtime regression without reproduction (use `studio-bug-fixer`) or approve your own final release claims without `studio-claim-verifier`.

## Workflow
1. **Restate & Read-Only Inspect (Before Mutating Anything):**
   - Read `AGENTS.md`, `PROGRESS.md`, `specs/00-architecture.md`, and the active `specs/0X-<slice>/SPEC.md`. Restate goal, `owned_paths`, explicit non-goals, and constraints concisely.
   - Read target files, callers, and existing shared helpers BEFORE planning edits (`Chesterton's Fence`).
   - Run read-only `node scripts/checks-before-coding.mjs <owned_paths>` to pull every `REVIEW.md` rule triggered by the files you plan to touch. Answer each item upfront in your plan.
2. **Plan First, Wait for Approval, Then Hydrate & Build in Small Chunks:**
   - In **Plan mode**, state exact file changes, thin OSS adapter wrapper (`lib/adapters/*`), validation rules (`zod`), and test plan. STOP and wait for user approval before running install/setup commands or editing files.
   - Upon approval (`Execute`), hydrate environment first (`bash scripts/run-env.sh --sync-only`, using `--update-lock --sync-only` if `pixi.toml` changed, plus `bash scripts/setup-system.sh` if container recycled and native apt deps exist).
   - Edit ONE logical file at a time inside active `owned_paths`. Reuse existing helpers—never duplicate protocol/auth/DB logic.
   - Bind internal listeners to loopback (`127.0.0.1`) and port `3000`; always read `process.env.APP_URL` for public URLs/OAuth redirects.
3. **TDD & Incremental Checks:**
   - Write failing tests (`RED`) covering happy paths, `400`/`403` invalid inputs, and realistic edge cases (`&`, long non-ASCII, empty payloads) before finalizing code (`GREEN`).
   - Use isolated throwaway test folders or `@electric-sql/pglite` (Postgres + Drizzle)—never user or shared DBs. If the same check fails **3 rounds in a row**, STOP (`Three Strikes`), log root cause + exact commands in `LEARNINGS.md`, and escalate.
4. **Pre-Handoff Hygiene:**
   - Run `npm run ops:verify` (`floor-guard`, `studio-gate`, `lint`, `test`) and `npx tsc --noEmit`. Do NOT run heavy `npm run build` over an active `:3000` dev server inside the 4 GiB container. Update `PROGRESS.md` ONLY after `studio-claim-verifier` passes.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let me generate all 8 files in one big edit so I finish faster" | Big-bang edits hide circular imports, contract mismatches, and AI slop (`// ... rest of code`); MDM rules force small verified chunks one file at a time. |
| "I'll check `REVIEW.md` after writing the feature" | Running `checks-before-coding.mjs` upfront catches OAuth, path-traversal, and proxy traps before a single wrong line is written. |

## Red Flags
- Coding before running `node scripts/checks-before-coding.mjs` and reading `specs/00-architecture.md`
- Editing files outside the active slice's `owned_paths`
- Writing `// TODO:`, `// ... rest of`, `@ts-ignore`, `.skip`, or fake dummy fallback arrays
- Printing secrets, token prefixes, or token lengths in console/logs

## Verification
- [ ] `node scripts/checks-before-coding.mjs` checklist items addressed in implementation
- [ ] Only files inside active `owned_paths` (plus tests & `PROGRESS.md`) were touched
- [ ] `node scripts/floor-guard.mjs --all`, `npx tsc --noEmit`, `npm run lint --if-present`, and unit tests pass after final edit
