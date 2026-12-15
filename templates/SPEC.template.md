---
id: segment-id
schema_version: 1
depends_on: []
owned_paths:
  - app/
  - src/segment/
  - tests/segment/
framework: Next.js | React | Angular | XR Blocks | Android
persistence: Firebase | Cloud SQL | None
auth_model: 1P_Google | 3P_Manual_OAuth | None
build_cmd: "npm run lint && npx tsc --noEmit"
test_cmd: "npm test"
verify_url: "http://localhost:3000"
---

# Segment Spec: [Segment Name]

## Objective
[What this vertical segment delivers, who consumes it, and measurable binary pass/fail criteria.]

## Cross-Segment Contracts (`segments/_contracts/`)
- **Provides:** [Exact API route shapes, DB tables/collections, or TypeScript interfaces exported to `segments/_contracts/<id>.md`]
- **Consumes:** [Exact upstream contract consumed]

## Validated OSS Reuse (Zero License Filtering)
| Candidate | Source (`deps.dev` / `github` / etc.) | Verified URL (`--verify-url`) | Pinned Ref | Reuse % & Mechanism | Thin Adapter Wrapper Path |
|---|---|---|---|---|---|
| [Name] | `deps.dev` | `https://...` | `v1.2.3` | [What 80-90% mechanism is adopted] | `lib/adapters/<name>.ts` |

## Remaining Custom Logic (10-20% Net-New)
[Exact algorithms, server route wiring, validation (`zod`), error JSON envelopes, and edge cases.]

## AI Studio Runtime, Secrets & Tooling
- **Env Placeholders (`.env.example`):** [List keys only; `GEMINI_API_KEY` & `APP_URL` auto-injected]
- **External Callback URLs (if 3P OAuth):** `${APP_URL}/auth/callback` (both dev & shared URLs)
- **`pixi.toml` Extra Dependencies (only if needed):** [Keep minimal for 4 GiB RAM]
- **Offloaded to `.github/workflows/ci.yml` (`16 GiB`):** [Heavy builds / full E2E / Docker]

## Boundaries (Three-Tier)
- **Always Do:** Write failing tests first, stay inside `owned_paths`, wrap OSS behind thin ACL, use `process.env.APP_URL`
- **Ask First:** Changing `segments/_contracts/`, touching another segment's `owned_paths`, exceeding 3 failure strikes
- **Never Do:** Hardcode secrets or `NEXT_PUBLIC_` keys, derive OAuth redirects from `req.headers.host`, set `Partitioned` on `SameSite=None` cookies, weaken assertions

## Acceptance Criteria
- [ ] [Observable, testable criterion 1]
- [ ] [Observable, testable criterion 2]
- [ ] `node scripts/studio-gate.mjs` + `playwright-cli` on `http://localhost:3000` pass with zero console errors
