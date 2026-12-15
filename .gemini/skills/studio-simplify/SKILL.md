---
name: studio-simplify
description: Refactors working code incrementally to eliminate duplication, flatten deep nesting, strip hardcoded localhost URLs or magic constants, and remove dead shims without changing behavior or breaking tests. Use after tests pass to simplify implementation cleanly before final review.
---

# Studio Simplify (Anti-Hardcoding & Incremental Refactoring)

## Overview
Applies Chesterton's Fence before cleaning up newly passing implementations: eliminates copy-pasted handlers, flattens nested conditionals with early returns, extracts duplicated logic into shared helpers, and guarantees all tests remain green after every small edit.

## When to Use
- Immediately after `studio-feature-builder` or `studio-bug-fixer` tests turn green and before final `studio-code-review`
- Whenever handlers duplicate validation, hardcode magic thresholds/URLs, or nest 4+ levels deep
- **Do NOT use** to add new unrequested features, broaden scope outside active `owned_paths`, or delete failing edge-case guards.

## Workflow
1. **Chesterton's Fence (Read Callers & Tests First):**
   - Inspect every caller and unit test covering the file you are simplifying so defensive edge-case checks are preserved verbatim.
2. **Targeted Cleanup Pass (Small Steps):**
   - Extract repeated error envelopes, validation blocks, or fetch wrappers into one shared helper inside the module or `lib/`.
   - Replace hardcoded URLs/ports (`http://localhost:3000` in server redirects/links) with `process.env.APP_URL` or named config constants.
   - Flatten nested `if/else` chains using early returns and remove unused imports, dead variables, and pass-through shims.
3. **Continuous Re-Verify After Each Step:**
   - Run `npx tsc --noEmit`, `npm test`, and `node scripts/floor-guard.mjs --all` after each incremental edit; revert immediately if any assertion breaks instead of piling fixes.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "The feature works now, cleaning up duplicate routes might break something" | Leaving copy-pasted code causes bug-fix drift later; small tested refactors take 2 minutes and keep code maintainable across sessions. |
| "Let me rewrite all 5 files at once to make the architecture cleaner" | Big-bang rewrites violate MDM small-chunk discipline and cause hard-to-trace regressions. |

## Red Flags
- Refactoring files outside active slice `owned_paths`
- Introducing new abstractions for single-use 3-line helpers (over-engineering)
- Removing input validation or `Origin` CSRF checks while simplifying route handlers

## Verification
- [ ] `npx tsc --noEmit`, `npm run lint --if-present`, and tests exited `0` after the final simplification edit
- [ ] `node scripts/floor-guard.mjs --all` exited `0` with zero duplicated routes or hardcoded URLs remaining
