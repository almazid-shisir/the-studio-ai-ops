---
name: studio-spec-discuss
description: Runs Day-1 sequential interview, segment decomposition, contract freeze, LEARNINGS.md initialization, and Spec-Only Stop Gate inside Google AI Studio Build. Use when planning a new app, running Day-1 architecture discovery, or locking stage1-gate.json before writing application code.
---

# Studio Day-1 Spec Discussion & Contract Freeze

## Overview
Drives unambiguous Day-1 specification inside `/app/applet/` before touching `app/` or `src/`. Hydrates `/tmp/studio-env` via `scripts/run-env.sh`, runs `studio-oss-hunter`, locks framework/persistence/OAuth invariants in `AGENTS.md` and `segments/`, and enforces a hard **Spec-Only Stop Gate**.

## When to Use
- Starting any new project or major feature in Google AI Studio Build
- When framework (`Next.js`, `React`, `XR Blocks`, `Android`), DB (`Firebase`, `Cloud SQL`), auth (`1P` vs `3P OAuth`), or cross-module boundaries are unresolved
- **Do NOT use** to write production UI or route code before `.planning/stage1-gate.json` is `APPROVED`.

## Workflow
1. **Hydrate Tools:** Run `bash scripts/run-env.sh --sync-only` so `jq`, `gh`, `rg`, and `sqlite` live cleanly under `/tmp/studio-env` (`.pixi` symlinked).
2. **Clarify & Decompose:** Resolve ambiguity until >=95% confident. Partition into vertical segments inside `segments/manifest.json` with acyclic `depends_on` and disjoint `owned_paths`.
3. **OSS Hunt & Contracts:** Dispatch `studio-oss-hunter` (`node scripts/oss-fetch.mjs`), populate `segments/<id>/SPEC.md` and `CONSTRAINTS.md` from `templates/`, declare secret names in `.env.example`, freeze `segments/_contracts/`, and initialize `.planning/LEARNINGS.md` and `AGENTS.md`.
4. **Lock & Stop:** Trigger `studio-spec-review`, compute SHA-256 hashes with `node scripts/studio-gate.mjs --lock`, set `.planning/stage1-gate.json` = `APPROVED`, and STOP before editing `app/` or `src/`.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let's scaffold UI pages first and document APIs afterward" | Chat context drifts and `Restore version` resets disk without updating chat memory; disk specs prevent rework. |
| "I'll install extra CLI binaries directly in `/app/applet`" | Binary bloat breaks snapshots and hits GitHub 100 MB limits; keep binaries in `/tmp/studio-env` via `pixi.toml`. |

## Red Flags
- Writing `app/**` or `src/**` files during the Spec-Only phase
- Missing `process.env.APP_URL` or OAuth callback specs when `3P OAuth` is selected
- Overlapping `owned_paths` or circular `depends_on` in `segments/manifest.json`

## Verification
- [ ] `AGENTS.md`, `.env.example`, `segments/manifest.json`, and `segments/_contracts/` written on disk
- [ ] `node scripts/studio-gate.mjs` exited `0`
- [ ] Execution halted cleanly before modifying `app/` or `src/` pending user approval
