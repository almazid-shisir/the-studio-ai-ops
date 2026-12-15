# Review Checklist (`REVIEW.md`)

> Checked before coding via `node scripts/checks-before-coding.mjs <paths>` and audited during `studio-code-review`.
> Turn every recurring bug miss into a permanent line here (`Every miss changes the system`).

## Global Evidence & Quality Gates
- **Triggered by:** **
- [ ] Builder ran `node scripts/checks-before-coding.mjs` before editing code and stayed inside active slice `owned_paths`.
- [ ] Real execution proof collected after the final edit (`Verified:` / `Not verified:` stamped from actual outputs, never memory).
- [ ] Realistic hostile inputs tested (`&`, query strings, non-ASCII/RTL strings, empty inputs, invalid origins)—not only tidy toy inputs.
- [ ] Zero AI slop (`// TODO:`, `// ... rest of`, `@ts-ignore`, `.skip`, dummy fallback arrays) verified via `node scripts/floor-guard.mjs --all`.
- [ ] Test validity verified: tests fail cleanly when production logic is broken.

## API Routes, Auth & Nginx Proxy Safety
- **Triggered by:** app/api/**, pages/api/**, server.ts, lib/auth/**, src/server/**
- [ ] Public redirects and OAuth `redirect_uri` derive from `process.env.APP_URL`, NEVER `req.headers.host`, `req.url`, or `nextUrl.origin`.
- [ ] Cross-origin 3P OAuth launches `window.open('/api/auth/start')` (setting `oauth_state` first-party on `APP_URL`), verifies strict `APP_URL` `targetOrigin`/`event.origin` on `window.opener.postMessage`, sets `HttpOnly; SameSite=None; Secure` (`SameSite=Lax` without `Secure` for plain-HTTP non-prod loopback, WITHOUT `Partitioned`), and provides a memory-only bearer fallback if iframe cookies are blocked.
- [ ] Every state-mutating cookie endpoint (`POST`, `PUT`, `PATCH`, `DELETE`) fails closed in `production` if `APP_URL` is missing/invalid, rejects absent or `'null'` `Origin` with `403`, and allows loopback `localhost:3000`/`127.0.0.1:3000` ONLY when `NODE_ENV !== 'production'`.
- [ ] Payloads validated strictly (`zod` or schema checks); `400`/`403`/`500` JSON envelopes leak zero stack traces or secret values.

## Frontend UI & Responsive Craft
- **Triggered by:** app/**/page.tsx, components/**, src/components/**, src/App.tsx
- [ ] All interactive controls expose semantic HTML + accessible `aria-label` / `<label>` and consistent color/contrast tokens.
- [ ] All states handled (`default`, `loading`, `empty`, `error`, `disabled`); zero fake mock data arrays or no-op button handlers.
- [ ] Headless Chromium `/usr/local/bin/playwright-cli` verified at Desktop (`1440px`) and Mobile (`390px`) with `0` console/page errors.

## Persistence, File Paths & External Integrations
- **Triggered by:** lib/db/**, lib/adapters/**, prisma/**, drizzle/**, src/db/**
- [ ] File operations resolve against a fixed root and block `..` path traversal and symlink escapes.
- [ ] Automated tests use isolated throwaway folders or `@electric-sql/pglite` (Postgres + Drizzle) locally / CI `postgres:16`—never user/shared Cloud SQL data paths.
- [ ] External OSS packages sit behind thin adapter wrappers matching `specs/00-architecture.md` contracts.

## Environment, Pixi & CI Infrastructure
- **Triggered by:** scripts/**, pixi.toml, .github/workflows/**, package.json
- [ ] Heavy binaries live in `/tmp/studio-env` (`pixi.lock`)—zero `>50 MB` archives or `.pixi/` committed to Git.
- [ ] System OS dependencies recorded declaratively in `scripts/setup-system.sh` with non-interactive flags and `apt-get clean`.
