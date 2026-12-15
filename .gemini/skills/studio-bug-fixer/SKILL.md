---
name: studio-bug-fixer
description: Reproduces reported crashes, runtime regressions, failing tests, or UI/API defects first, traces root cause to exact file and line, fixes the entire bug class across sibling call sites, adds a regression test plus guard rule, and enforces the 3-strikes stop rule. Use when debugging failing builds, broken endpoints, runtime errors, or regressions.
---

# Studio Bug Fixer (Root-Cause & Whole-Class Regression Cure)

## Overview
Distilled from AI Rulebook's `bug-fixer` protocol (~1,070 real runs): never guess fixes from symptoms, always capture a failing reproduction first, eliminate the entire family of identical bugs across the repo (`rg`), and permanently convert the miss into a regression test + `REVIEW.md` / lint rule.

## When to Use
- Investigating failing TypeScript/build/CI logs, runtime exceptions, `4xx`/`5xx` API defects, OAuth cookie breaks, or broken preview rendering
- Diagnosing a bug reported from Playwright or user testing
- **Do NOT use** for greenfield feature slices (use `studio-feature-builder`) or blind retry loops without reading stderr/stack traces.

## Workflow
1. **Reproduce First & Keep Evidence (`RED`):**
   - Run the exact failing step (`npm test`, `curl`, or `/usr/local/bin/playwright-cli`) using an isolated throwaway data directory.
   - Keep the untouched failing repro test/command output (`line`, `status`, `error message`)—never guess a fix if you cannot reproduce or locate evidence.
2. **Trace Root Cause & Hunt the Entire Class:**
   - Trace the execution path backward to the root defect (`file:line`), not the downstream crash symptom.
   - Use `bash scripts/run-env.sh rg "<pattern>"` to find **every sibling call site** sharing the same flawed pattern (`unchecked path join`, `req.headers.host`, `Partitioned` cookie, missing error envelope, blocking call). Fix the entire class together—not one instance.
   - Never assume a protocol/parser fix works by testing only against itself; test against realistic/hostile inputs (`&`, query strings, RTL/Unicode text, empty/huge inputs).
3. **Prevent Recurrence (`Every Miss Changes the System`):**
   - Write a failing-before / passing-after regression test that prints the concrete actual vs expected failure message on failure.
   - If the bug class can recur across commits, add a concise rule to `REVIEW.md` (and/or `scripts/floor-guard.mjs` when statically detectable) so reviewers and prebuild hooks catch it automatically.
4. **Clean Verification & Three Strikes Halt:**
   - Re-run reproduction, test suite, `node scripts/floor-guard.mjs --all`, and `npx tsc --noEmit`.
   - **Three Strikes:** If the same check fails **3 consecutive attempts**, STOP blind edits immediately, document what was tried and exact error output in `LEARNINGS.md`, and escalate.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Adding a quick `if (!x) return` right where it crashed fixes it" | Patching symptoms leaves 5 sibling bugs alive and hides upstream corruption; fix the root cause and the whole family. |
| "Let me re-run the test command one more time, maybe it was a flake" | Never rerun until green; inspect logs/timing/state and prove whether it is deterministic or timing-coupled. |

## Red Flags
- Editing implementation code before observing a failing reproduction or trace
- Fixing one `req.headers.host` or unchecked input site while leaving 3 sibling routes broken
- Using `sleep` hacks or `.skip` to bypass a flaky test
- Exceeding 3 consecutive identical failures without stopping to log in `LEARNINGS.md`

## Verification
- [ ] Exact failing reproduction captured before the fix (`file:line` + error observed)
- [ ] All sibling instances checked via `rg` and fixed together
- [ ] Regression test + `REVIEW.md` / guard update (if systemic) added and passing alongside `floor-guard.mjs --all`
