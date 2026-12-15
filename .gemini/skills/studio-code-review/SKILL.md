---
name: studio-code-review
description: Performs an independent read-only 6-axis code and security review auditing diffs against AGENTS.md and REVIEW.md checklists, test validity, realistic hostile inputs, Nginx APP_URL proxy safety, SameSite=None OAuth iframe cookies, Origin CSRF checks, and NEXT_PUBLIC_ secret leaks. Use when reviewing completed slices, auth/API routes, or pre-merge diffs.
---

# Studio Code Review (Independent MDM 6-Axis & Security Audit)

## Overview
Distilled from AI Rulebook's `code-reviewer` and `security-reviewer` mandates: treats every completed diff or slice as untrusted until verified line-by-line against `AGENTS.md`, `REVIEW.md` checklist triggers, test validity, realistic hostile inputs, and Google AI Studio runtime invariants (`:3000`, `APP_URL`, `SameSite=None`, secret isolation).

## When to Use
- After completing and simplifying a feature slice (`specs/0X-<slice>/`) or bug fix, before invoking `studio-claim-verifier`
- Whenever reviewing `/api/*` endpoints, OAuth flows, database queries, file-path parsing, or pre-push diffs
- **Do NOT use** to silently edit files while reviewing—read-only judge first; report findings strictly before fixing!

## Workflow
1. **Load Base Rules & Checklist First:**
   - Read `AGENTS.md`, `specs/00-architecture.md`, `specs/0X-<slice>/SPEC.md`, and run `node scripts/checks-before-coding.mjs <changed_paths>` to load all triggered `REVIEW.md` gates.
2. **Verify Static Security & Anti-Slop Gates:**
   - Run `node scripts/floor-guard.mjs --all` to catch suppressions, `.skip`, `// TODO:`, invisible Unicode control chars, secret patterns, `req.headers.host` redirects, and `Partitioned` cookies.
3. **Trace Code Paths & Test Validity (`No Trusting Green Blindly`):**
   - Inspect error paths, realistic hostile inputs (`..` traversal, `&` query params, empty payloads, invalid `Origin` headers, slow/403 upstream responses), and producer-consumer schema alignment.
   - Audit tests themselves: *would each test ACTUALLY fail if the production logic were broken?* Flag tautological tests or mocked happy-path-only assertions.
   - Audit AI Studio Auth/Proxy rules: `process.env.APP_URL` for `redirect_uri` & redirects (never `req.headers.host`, `req.url`, or `nextUrl.origin`), `window.open('/api/auth/start')` first-party `oauth_state` flow, strict `APP_URL` `targetOrigin`/`event.origin` on `window.opener.postMessage` + memory-only bearer fallback when iframe cookies are blocked, `HttpOnly; SameSite=None; Secure` (`SameSite=Lax` without `Secure` for plain-HTTP non-prod loopback, NEVER `Partitioned`), fail-closed production `APP_URL`, and `403` rejection on absent/`'null'`/external `Origin` (allowing loopback `http://localhost:3000` / `http://127.0.0.1:3000` strictly when `NODE_ENV !== 'production'`).
4. **Deliver Ranked Verdict:**
   - Verdict: `PASS` | `CHANGES NEEDED` with exact `file:line`, failure scenario, severity (`[Blocker]`, `[Major]`, `[Nit]`), and smallest fix—repeated pattern listed once with all locations.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "Tests are green so the review can just skim imports" | Weak tests pass broken logic; MDM review explicitly tests whether unit tests would fail when production logic breaks and traces every secret path end-to-end. |
| "I noticed an issue so I'll patch and approve in the same breath" | Builder != Judge. Report exact findings cleanly first, fix carefully, then re-verify cleanly. |

## Red Flags
- `NEXT_PUBLIC_GEMINI_API_KEY`, private keys, or personal `/home/...` paths anywhere in source
- Unvalidated `req.headers.host` / `nextUrl.origin` in OAuth or webhook URLs
- Cookie mutations (`POST`/`PUT`/`PATCH`/`DELETE`) missing `Origin` CSRF validation
- Tests mocking away the exact behavior being verified

## Verification
- [ ] Triggered `REVIEW.md` items evaluated line-by-line against current code on disk
- [ ] `node scripts/floor-guard.mjs --all` exited `0`
- [ ] Zero unresolved `[Blocker]` or `[Major]` security/correctness issues remain
