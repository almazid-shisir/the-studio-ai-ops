---
name: studio-simplify
description: Simplifies working code, removes hardcoded ports/URLs/thresholds, eliminates duplicate branches, and flattens nesting incrementally. Use after tests pass and before final verification cleanup.
---

# Studio Simplify (Anti-Hardcoding & Bloat Cleanup)

## Overview
Refactors working implementations into concise, readable, modular code without changing external behavior or leaving hardcoded local assumptions inside `/app/applet/`.

## When to Use
- Immediately after green tests and before running `studio-verify`
- When code duplicates logic, nests deeply, or hardcodes URLs, ports, timeouts, or stub data
- **Do NOT use** to introduce new features or weaken existing assertions.

## Workflow
1. Read target file, callers, and tests before modifying (Chesterton's Fence).
2. Remove hardcoded URLs/ports (`localhost:3000` inside public links or OAuth configs -> `process.env.APP_URL` / config constants) and eliminate fake fallback stubs.
3. Extract shared helpers for duplicate branches, apply early returns to flatten deep nesting, and remove dead shims or pass-through wrappers.
4. Run build/typecheck and tests after every incremental edit; revert immediately if anything fails.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Preview rendered cleanly so messy copy-pasted handlers are fine" | Hardcoded URLs and duplicated branches break shared deployments and subsequent feature edits. |
| "I will rewrite five modules together cleanly" | Big-bang refactors introduce subtle regressions; simplify one step at a time with tests after each. |

## Red Flags
- Hardcoded secrets, dummy arrays, or origin URLs in client/server code
- Modifying files outside the active segment's `owned_paths`
- Dropping edge-case input validation while refactoring

## Verification
- [ ] Tests and `npx tsc --noEmit` exited `0` after the final simplification edit
- [ ] `node scripts/floor-guard.mjs --all` exited `0`
