---
name: app-admin
description: Contract and rules for the admin panel web app (apps/admin) - sections per role, how it signs in and talks to the BFF. Use when adding an admin screen or changing who may see one.
---

# apps/admin

**Stack:** React + Vite + TypeScript, react-router, vitest + Testing Library. Web only. Served on port 8088 in
development; own container and Deployment later.

## Rules

- Roles: `ADMIN` (all), `SUPPORT` (Users only), `ANALYST` (Usage and Reports only). One table,
  `src/features/session/model/access.ts`; a new section is a new entry there plus a page in `src/app/App.tsx`.
  The BFF (`src/services/adminAccess.ts`) and the upstream services enforce the same roles; the UI only hides.
- Calls go to the BFF's `/api/admin/**` through `src/api/http.ts`: same origin, cookie `tf_admin`, header
  `x-csrf-token` (from `/api/admin/me`) on every POST/PUT. A 401 shows the signed-out state.
- Sign-in is a redirect to `/api/admin/auth/login`; the app never sees tokens or passwords.
- Never show or log tax data or document contents; users are identified by email and id only.
- Layout follows the code guidelines: `src/app` and `src/pages` hold screens only; features keep
  `components/`, `hooks/`, `api/`, `model/`. Colours come from the CSS tokens, never hard-coded.
- Tests mock `fetch` (`test/helpers.tsx`); no test talks to a real BFF.
