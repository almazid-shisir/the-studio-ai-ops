# Architecture Blueprint (`specs/00-architecture.md`)

## 1. System Overview & Target Stack
- **Framework:** `Next.js` | `React (Vite)`
- **Persistence:** `Cloud SQL (Postgres + Drizzle)` | `Firebase (Firestore + Auth)` | `None`
- **Test Postgres Harness (if Cloud SQL):** `@electric-sql/pglite` (local/Vitest) + `postgres:16` service container (GitHub Actions CI)
- **Auth Model:** `1P Google/Firebase` | `3P Manual OAuth (window.open + postMessage fallback)` | `None`

## 2. Core Data Contracts & Shared Interfaces
- **Canonical Entities / Schemas:** [Define Drizzle tables / Firestore collections / Zod schemas]
- **Thin OSS Adapter Boundaries (`lib/adapters/*`):** [Every adopted OSS library + pin ref + wrapper contract]
- **Auth / Session & Proxy Contract:**
  - Server listens on port `3000` (Vite apps pin `server: { host: '127.0.0.1', port: 3000 }` in `vite.config.*`)
  - Public links and OAuth `redirect_uri` derive from `process.env.APP_URL` (NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`)
  - Trigger 3P OAuth popups via `window.open('/api/auth/start')` (top-level sets `oauth_state` cookie first-party on `APP_URL`, then 302-redirects to provider)
  - Cookie flags: `HttpOnly; SameSite=None; Secure` (`https:` or `NODE_ENV === 'production'`, `SameSite=Lax` without `Secure` for plain-HTTP non-prod loopback, NEVER `Partitioned`)
  - Popup callback sends exchange code via `window.opener.postMessage(..., expectedAppOrigin)` with strict `event.origin === expectedAppOrigin` verification; `/api/auth/exchange` sets cookie AND returns a short-lived memory-only bearer token fallback if iframe cookies are blocked
  - Mutation `Origin` check: fail-closed when `NODE_ENV === 'production'` and `APP_URL` missing/invalid; reject absent/`'null'` `Origin` with `403`; allow `new URL(process.env.APP_URL).origin` (+ `http://localhost:3000` & `http://127.0.0.1:3000` strictly when `NODE_ENV !== 'production'`).

## 3. Slice Ownership Matrix (Must Be Disjoint)
| Slice ID | Folder | `depends_on` | `owned_paths` | Health Check URL |
|---|---|---|---|---|
| `01-core` | `specs/01-core` | `[]` | `lib/** app/api/health/**` | `http://127.0.0.1:3000/api/health` |

## 4. Explicit Out-of-Scope / Rejected Complexity (YAGNI)
- [List intentionally deferred items so builders do not improvise bloat.]
