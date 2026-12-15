---
name: studio-ui-craft
description: Crafts modular, accessible frontend UI screens and visual dashboard themes with explicit CSS design tokens, semantic aria-labels, complete loading/empty/error states, zero fake mock data, and headless Chromium Playwright audits across desktop and mobile viewports on http://localhost:3000. Use when building UI layouts, Tailwind views, forms, themes, or fixing visual issues.
---

# Studio UI Craft (Anti-Slop Design & Playwright DOM Audit)

## Overview
Distilled from AI Rulebook's `ui-designer` discipline and Google AI Studio `playwright-cli` tooling: eliminates generic AI UI slop (`Lorem ipsum`, mismatched spacing, missing disabled/error states, broken mobile layouts, unlabelled controls) by enforcing shared component kits, semantic tokens, and live Chromium inspection.

## When to Use
- Implementing UI screens, forms, dashboards, themes, responsive layouts, or interactive React/Next.js components
- Auditing or polishing visual components before `studio-claim-verifier`
- **Do NOT use** fake mock arrays, hardcoded placeholder telemetry, or claim a UI works solely because `npm run build` succeeded.

## Workflow
1. **Shared Kit & Design Token Contract First:**
   - Inspect existing components (`components/`, CSS variables, `app/layout.tsx`) before creating new widgets—fix shared components rather than duplicating button/card variants.
   - Define consistent semantic color roles (`primary action`, `danger`, `success`, `muted/surface`) using CSS variables/Tailwind tokens with WCAG-compliant contrast in both light/dark states.
2. **Complete State Matrix & Accessibility:**
   - Every interactive view MUST cleanly implement: `default`, `loading` (skeleton/disabled state), `empty` (real actionable message), `error` (recoverable retry banner, never silent failure), and `disabled`.
   - Every button, input, toggle, and modal MUST have semantic HTML, keyboard focusability, and descriptive `aria-label` / `<label>` bindings.
   - Populate previews with realistic domain content or real `/api/*` data—NEVER `Math.random()` metrics, fake user names, or hardcoded `http://localhost:3000` fetch URLs (use relative `/api/*` paths in browser fetches).
3. **Automated Browser Audit via `/usr/local/bin/playwright-cli`:**
   - Start or verify the dev server listening cleanly on port `3000`.
   - Run `/usr/local/bin/playwright-cli` against `http://localhost:3000` covering key routes at BOTH **Desktop (`1440x900`)** and **Mobile (`390x844`)** viewports:
     - Verify `0` uncaught `pageerror`s and `0` console errors/hydration warnings.
     - Test long strings, `&` characters, non-ASCII/RTL text wrapping, and horizontal overflow (`scrollWidth <= innerWidth`).
     - Confirm all interactive forms/modals execute cleanly and clean up temporary Playwright artifacts before finishing.

## Common Rationalizations
| Rationalization | Reality |
|---|---|
| "TypeScript compiled and Vite bundled cleanly, so the page renders fine" | Client hydration mismatches, broken CSS flex layouts, 404 fetches, and z-index modal overlaps only appear in a live browser (`playwright-cli`). |
| "I'll add realistic hardcoded array items for now and wire `/api` later" | Hardcoded mock arrays pass visual glances and ship fake non-functional apps; wire real routes or throwaway seeded test DBs immediately. |

## Red Flags
- Client components reading `process.env.GEMINI_API_KEY` or `NEXT_PUBLIC_` server secrets
- UI buttons with `onClick={() => {}}` no-op stubs or static hardcoded mock dashboards
- Skipping mobile viewport (`390x844`) or ignoring hydration warnings in browser console logs

## Verification
- [ ] Zero fake mock data arrays or no-op button stubs in components
- [ ] All states (`loading`, `empty`, `error`, `disabled`) implemented cleanly
- [ ] `/usr/local/bin/playwright-cli` audit on `http://localhost:3000` passed across Desktop & Mobile with `0` console/page errors
