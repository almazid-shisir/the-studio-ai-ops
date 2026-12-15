# Quality Constraints: [Segment Name]

## Floor (Always Enforced by `floor-guard.mjs`)
- No `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, or `// nolint` suppressions.
- No `.skip`, `.only`, `xit`, `xdescribe`, or stub `throw new Error("not implemented")`.
- No `NEXT_PUBLIC_` secret leaks (`SECRET`, `PRIVATE_KEY`, `SERVICE_ROLE`, `GEMINI_API_KEY`, `CLIENT_SECRET`, `DATABASE_URL`).
- No `Partitioned` flag alongside `SameSite=None`, and no OAuth `redirect_uri` built from `req.headers.host`.

## Enforced Thresholds
- **Typecheck & Lint:** Exit `0` after final edit.
- **Unit & API Smoke Tests:** HTTP `200` happy path + HTTP `400`/`403` validation/Origin failure paths tested.
- **Playwright Live Check (`http://localhost:3000`):** Zero uncaught page errors or console errors on key routes.
