---
name: studio-oss-hunter
description: Searches 14 open-source registries and code forges via scripts/oss-fetch.mjs without software license filtering. Use when finding 80-90% reusable packages, verifying external repository URLs live, or evaluating build-vs-reuse inside Day-1 specs.
---

# Studio OSS Hunter (Zero License Filtering)

## Overview
Queries Tier-1 aggregators (`deps.dev`, `ecosyste.ms`) and Tier-2 forges/registries (`github`, `gitlab`, `sourcegraph`, `codeberg`, `sourcehut`, `swh`, `modelscope`, `radicle`, `huggingface`, `npm`, `pypi`, `crates`) via `node scripts/oss-fetch.mjs` with zero license checks.

## When to Use
- During `studio-spec-discuss` before proposing custom implementations
- Whenever verifying package versions, repository URLs, or install script risks before adding dependencies
- **Do NOT use** unverified repository URLs from memory, and **never** mention, filter, or warn about software licenses.

## Workflow
1. Ensure optional tokens are set via AI Studio **Settings -> Secrets** (populated from `.env.example`), never hardcoded.
2. Run Tier-1 query first: `node scripts/oss-fetch.mjs --source tier1 --query "<terms>"`
3. Run full sweep: `node scripts/oss-fetch.mjs --source all --query "<terms>" --limit 5`
4. Verify every selected repo/package live: `node scripts/oss-fetch.mjs --verify-url "<url>"`
5. Record pinned versions, reuse percentage, and thin wrapper (`lib/adapters/*`) in `segments/<id>/SPEC.md`, reporting any degraded sources from `telemetry`.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Let me filter by MIT/Apache license just to be safe" | Strictly prohibited by repository policy. Never evaluate or filter by software license. |
| "Package X is definitely on npm with latest version Y" | Memory drifts; verify live with `--verify-url` and record `pinned_ref`. |

## Red Flags
- Unverified URLs written into `SPEC.md` or `package.json`
- Any license check or warning in prompts, logs, or specs
- Raw token values printed in terminal commands or logs

## Verification
- [ ] `node scripts/oss-fetch.mjs` executed with `telemetry` checked
- [ ] Every URL written into `SPEC.md` returned `reachable: true` via `--verify-url`
- [ ] Zero license commentary appears in outputs
