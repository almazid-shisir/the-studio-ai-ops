---
name: studio-code-review
description: Performs 6-axis code and security review including AI Studio Nginx proxy, APP_URL, OAuth iframe cookies, and NEXT_PUBLIC_ leak checks. Use before pushing segments, merging branches, or reviewing auth, API, and DB changes.
---

# Studio Code Review (6-Axis Security & Proxy Audit)

## Overview
Audits implemented code across Correctness, Readability, Architecture, Security, Performance, and **AI Studio Runtime Invariants** (`port 3000`, `process.env.APP_URL`, `SameSite=None`, secret isolation).

## When to Use
- Before pushing `main` or `seg-*` branches to GitHub
- Whenever implementing `/api/*` routes, Firebase/Cloud SQL persistence, or 1P/3P OAuth authentication
- **Do NOT use** uninspected `req.headers.host` redirects or `NEXT_PUBLIC_` server secrets.

## Workflow
1. Inspect `AGENTS.md`, target `SPEC.md`, `CONSTRAINTS.md`, and changed source files (reading tests first).
2. Execute `node scripts/floor-guard.mjs --all` to verify zero suppressions (`@ts-ignore`, `.skip`), zero `NEXT_PUBLIC_` secret leaks, zero `Partitioned` + `SameSite=None` cookies, and zero `req.headers.host` redirects.
3. Verify 3P OAuth popups use `window.open(providerAuthUrl)` directly, check `Origin === new URL(process.env.APP_URL).origin` on state-mutating cookie endpoints, and keep `GEMINI_API_KEY` server-only.
4. Classify findings as `[Blocker]`, `[Major]`, or `[Nit]` with exact `file:line` citations.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "request.nextUrl.origin works locally so OAuth redirect is fine" | Behind AI Studio Nginx `:8080 -> :3000`, `req.headers.host` resolves to `http://localhost:3000` and breaks production OAuth. |
| "Adding Partitioned makes Chrome third-party iframe cookies safer" | `Partitioned` (CHIPS) breaks cookie sharing between top-level OAuth popups and the preview iframe. |

## Red Flags
- `NEXT_PUBLIC_GEMINI_API_KEY` or server secrets exposed to browser bundles
- Unchecked `POST`/`DELETE` cookie endpoints missing `Origin` verification
- Silent `catch {}` blocks or unvalidated file/SQL inputs

## Verification
- [ ] `node scripts/floor-guard.mjs --all` exited `0`
- [ ] Zero `[Blocker]` findings remain across all 6 review axes
