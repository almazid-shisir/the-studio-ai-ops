---
name: studio-tdd-debug
description: Enforces Red-Green-Refactor TDD, Prove-It bug reproduction, Playwright headless repro, and the Three Strikes failure rule. Use when implementing domain logic, debugging failing APIs, or fixing UI regressions.
---

# Studio TDD & Systematic Debugging

## Overview
Combines Red-Green-Refactor unit tests with deterministic HTTP/`playwright-cli` bug reproduction and a strict 3-strikes halt rule to stop endless retry loops in AI Studio Build.

## When to Use
- Writing any new utility, schema parser, API handler, or domain workflow
- Debugging runtime errors, OAuth issues, or UI failures on `http://localhost:3000`
- **Do NOT use** `@ts-ignore`, `eslint-disable`, or `.skip` to force passing checks.

## Workflow
1. **RED:** Write a failing test (or minimal `curl` / `playwright-cli` repro script) proving the requirement or bug before modifying implementation code.
2. **GREEN:** Implement the minimal clean fix wrapped around pinned OSS/SDKs inside `owned_paths` until tests pass.
3. **REFACTOR:** Run `studio-simplify` while keeping every assertion green.
4. **Three Strikes Rule:** If the same check/build fails **3 consecutive rounds**, STOP, document exact commands and errors in `.planning/LEARNINGS.md`, and pause instead of guessing.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let's test this endpoint manually in chat after finishing" | Unverified APIs fail validation edge cases (`400`/`403`); prove failure and pass deterministically. |
| "Re-running the exact same build might succeed now" | Identical retries waste quota and RAM; inspect root cause before retrying. |

## Red Flags
- Retrying an identical failing shell command 3+ times
- Adding `.skip` / `@ts-ignore` to pass CI (`floor-guard.mjs` blocks this)
- Skipping root-cause analysis after a **Restore version** disk rollback

## Verification
- [ ] Failing reproduction observed before the implementation edit
- [ ] Test suite and `node scripts/floor-guard.mjs --all` exited `0` after the fix
