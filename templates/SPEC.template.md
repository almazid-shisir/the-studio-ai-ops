---
id: 01-slice
schema_version: 2
depends_on: []
owned_paths:
  - app/slice/**
  - app/api/slice/**
  - src/slice/**
  - tests/slice/**
framework: Next.js | React (Vite) | Angular | XR Blocks | Android
persistence: Firebase | Cloud SQL | None
auth_model: 1P_Google | 3P_Manual_OAuth | None
test_cmd: "npm test"
verify_url: "http://127.0.0.1:3000"
---

# Slice Spec: [Slice Name]

## Objective
[What this vertical slice delivers, who consumes it, and measurable binary pass/fail criteria.]

## Contracts (`specs/00-architecture.md`)
- **Provides:** [Exact API route shapes, DB tables/collections, or TypeScript interfaces defined in `specs/00-architecture.md`]
- **Consumes:** [Exact upstream contract consumed]

## Validated OSS Reuse (Zero License Filtering)
| Candidate | Source (`deps.dev` / `github` / etc.) | Verified URL (`--verify-url`) | Pinned Ref | Reuse % & Mechanism | Thin Adapter Wrapper Path |
|---|---|---|---|---|---|
| [Name] | `deps.dev` | `https://...` | `v1.2.3` | [What 80-90% mechanism is adopted] | `lib/adapters/<name>.ts` |

## Remaining Custom Logic (10-20% Net-New)
[Exact algorithms, server route wiring, validation (`zod`), error JSON envelopes, and edge cases.]

## AI Studio Runtime, Secrets & Tooling
- **Env Placeholders (`.env.example`):** [List keys only; `GEMINI_API_KEY` & `APP_URL` auto-injected]
- **External Callback URLs (if 3P OAuth):** `${APP_URL}/auth/callback` (update when switching AI Studio accounts)
- **`pixi.toml` Extra Dependencies (only if needed):** [Keep minimal for 4 GiB RAM]
- **Heavy Build Offload (`.github/workflows/ci.yml`, `16 GiB`):** [Production `npm run build`, full E2E / `postgres:16` tests]

## Boundaries (Three-Tier)
- **Always Do:** Write failing tests first (use `@electric-sql/pglite` for Cloud SQL unit/API tests), stay inside `owned_paths`, wrap OSS behind thin ACL, use `process.env.APP_URL`
- **Ask First:** Changing `specs/00-architecture.md` contracts, touching another slice's `owned_paths`, exceeding 3 failure strikes
- **Never Do:** Hardcode secrets or `NEXT_PUBLIC_`/`VITE_`/`REACT_APP_` secret keys, derive OAuth redirects from `req.headers.host`, set `Partitioned` on `SameSite=None` cookies, weaken assertions, run `npm run build` over a live `:3000` dev server

## Acceptance Criteria
- [ ] [Observable, testable criterion 1]
- [ ] [Observable, testable criterion 2]
- [ ] `npm run ops:verify` + `node scripts/studio-gate.mjs --health-url "<verify_url>"` + `playwright-cli` on `http://localhost:3000` pass with zero console errors
