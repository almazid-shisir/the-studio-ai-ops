---
name: studio-spec-review
description: Audits Day-1 specifications in zero-history isolation via scripts/goldfish-audit.mjs or a fresh AI Studio session. Use before approving stage1-gate.json or after major updates to SPEC.md, AGENTS.md, or _contracts.
---

# Studio Spec Review (Stateless Goldfish Audit)

## Overview
Removes single-chat confirmation bias inside AI Studio Build using either `node scripts/goldfish-audit.mjs` (3 parallel zero-history `GEMINI_API_KEY` calls: Clarity, Design Critic, Readiness) or a fresh zero-history AI Studio chat tab reading only `segments/`.

## When to Use
- Before locking `.planning/stage1-gate.json` as `APPROVED`
- After restoring a Workspace Version or changing shared contracts under `segments/_contracts/`
- **Do NOT use** inline same-chat self-approval without running `goldfish-audit.mjs` or a separate clean session.

## Workflow
1. Choose fresh audit path:
   - Automated API audit (uses `GEMINI_API_KEY`): `node scripts/goldfish-audit.mjs --out spec_review_report.md`
   - Pro-quota manual audit: open a brand-new AI Studio chat on the synced repo and prompt it to review `segments/` + `CONSTRAINTS.md` + `_contracts/` as an independent critic.
2. Check 4 GiB RAM limits (`0B` swap), `DEFAULT_APP_PORT=3000`, `APP_URL` usage, `SameSite=None` OAuth safety, and `pixi.toml` footprint.
3. Resolve every `[Blocker]` item before unlocking `.planning/stage1-gate.json`.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "I just wrote SPEC.md in this chat so I can approve it myself" | Author bias hides missing env vars, port mismatches, and ambiguous contracts. |
| "Minor runtime details can wait until coding" | Nginx `:8080` host rewrites and OAuth cookie rules cause full rewrites if missed in Day-1 contracts. |

## Red Flags
- Approving `stage1-gate.json` with unresolved `[Blocker]` findings
- Missing `spec_review_report.md` audit trail
- Findings missing exact `SPEC.md` section references

## Verification
- [ ] `spec_review_report.md` generated via fresh stateless run (`0` remaining `[Blocker]` issues)
- [ ] `node scripts/studio-gate.mjs` exited `0`
