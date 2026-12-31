---
name: app-admin
description: Contract and rules for the admin panel web app (apps/admin) - sections per role, how it signs in and talks to the BFF. Use when adding an admin screen or changing who may see one.
---

# apps/admin

**Stack:** React + Vite + TypeScript, react-router, vitest + Testing Library. Web only. Served on port 8088 in
development. Deployed as its own image `admin-web` (`apps/admin/Dockerfile`, nginx-unprivileged on 8080,
static files, `nginx.conf` + `security-headers.conf`) and Deployment `deploy/k8s/base/apps/admin-web`.

**Builds alone:** `pnpm --filter @taxfiller/admin typecheck` and `pnpm --filter @taxfiller/admin test`; it uses only the `workspace:*` packages it declares, and CI runs it when it, one of those packages or the root lint and lock files change.

## Contracts

- [openapi/bff.yaml](../../contracts/openapi/bff.yaml): the `/api/admin/*` routes the app calls

## Deployment

- Host `admin.<env host>` (`admin.taxfiller.localhost` for local-vm) has its own Ingress `taxfiller-admin`:
  `/api/admin` goes through Kong to the BFF, `/` to admin-web. The BFF answers `/api/admin` only for the
  host in `ADMIN_APP_ORIGIN`; identity's `ADMIN_REDIRECT_URI` is `https://<admin host>/api/admin/auth/callback`.
  Both come from the generator table, never typed per environment.
- Prod only: annotation `nginx.ingress.kubernetes.io/allowlist-source-range` (list in
  `scripts/k8s-gen-overlays.mjs`, `ADMIN_ALLOW`). Details: `deploy/README.md`, section "Admin host".
- The CSP is `default-src 'self'` plus what the app uses: inline style attributes, Google Fonts (`index.html`),
  `frame-ancestors 'none'`. Adding any other external origin to the app means changing `security-headers.conf`.
- Secrets in `app-credentials`: `ADMIN_CLIENT_SECRET` (identity and BFF), `BFF_SERVICE_CLIENT_SECRET`
  (identity; the BFF reads it as `FLAGS_CLIENT_SECRET`), `IDENTITY_MFA_KEY` (identity).

## Rules

- Roles: `ADMIN` (all, Refunds only for them), `SUPPORT` (Users, Accountants read only for decisions, Emergency access requests, Support inbox, Firm deletions read only), `ANALYST` (Usage and Reports only). One table,
  `src/features/session/model/access.ts`; a new section is a new entry there plus a page in `src/app/App.tsx`.
  The BFF (`src/services/adminAccess.ts`) and the upstream services enforce the same roles; the UI only hides.
- Calls go to the BFF's `/api/admin/**` through `src/api/http.ts`: same origin, cookie `tf_admin`, header
  `x-csrf-token` (from `/api/admin/me`) on every POST/PUT. A 401 shows the signed-out state.
- Sign-in is a redirect to `/api/admin/auth/login`; the app never sees tokens or passwords.
- Never show or log tax data or document contents; users are identified by email and id only.
- Layout follows the code guidelines: `src/app` and `src/pages` hold screens only; features keep
  `components/`, `hooks/`, `api/`, `model/`. Colours come from the CSS tokens, never hard-coded.
- Tests mock `fetch` (`test/helpers.tsx`); no test talks to a real BFF.

## Users screen (X16)

`src/features/users`: exact-email search (no listing, no partial search; the address stays in component state,
never in the URL), status, roles, last sign-in, second factor on or off, open sessions, resend verification (only
when unverified), lock or unlock, sign out everywhere. Role editing (ACCOUNTANT, SUPPORT, ADMIN, ANALYST; TAX_USER
shown fixed and always sent) appears for ADMIN only. Lock, sign out everywhere and role changes go through
`ConfirmDialog` with old to new. Problem codes become plain words in `model/user.ts` (`problemText`). Ticking ACCOUNTANT
here works only for an account with a verified accountant profile (409 `accountant_not_verified` otherwise; use the
Accountants screen); unticking it suspends that profile. Deletion requests are a later phase.

## Accountants screen (N01)

`src/features/accountants`: the verification queue from `GET /api/admin/accountants?status=` (filter: waiting,
verified, rejected, suspended), one row per request with the name, email and registration number the person typed,
the sending date and the last decision in words. SUPPORT and ADMIN see it; only ADMIN gets the buttons: approve
(waiting or suspended), reject (waiting), suspend (verified), each through `ConfirmDialog`; reject and suspend need a
reason from the closed list (`model/accountant.ts`, `REASONS`), never free text. Test `test/accountants.test.tsx`.

## Emergency access (PV13b)

`src/features/breakglass`, page `/emergency-access` (SUPPORT and ADMIN). Support: request form (account id from the
Users page, reason from the closed list, ticket reference only: no names or tax details), "My requests" with the status
in words (windows applied: lapsed, expired), Open on an approved one. While open: a sticky banner (who, whose account,
ticket and reason, minutes left, "End access") above the read-only case view (cases list or a case id from the ticket,
stored answers, documents list; nothing changes data). The token stays in the BFF; on return the page reads
`/active`. Admin: the approval queue with approve/reject through `ConfirmDialog`; one's own request shows no buttons
(identity refuses too). Test `test/breakGlass.test.tsx`.

## Overview, Usage and Reports (X15, X17)

`src/features/usage`: model (`usage.ts`: metric list, range validation mirroring the BFF `UsageRangeQuery`, funnel
rows, sums, CSV), api (`/api/admin/usage/{summary,daily,funnel}`), hooks (`useRemote`), components. ADMIN and
ANALYST only; Overview calls the summary only for those roles. Charts are hand-rolled SVG or CSS bars, each with a
text alternative. The CSV is built in the browser from the daily rows of one month and holds numbers only. Do not
add a chart library or any per-person data here. `model/analytics.ts` and `components/ProductAnalytics.tsx` (OP03) show the
summary's `analytics` (types from `AdminApi`, since bff.yaml does not declare the field yet); a missing field counts as off.

## System (PV22, absorbs the System screen of X18)

`src/features/system`: model (`system.ts`: row types, built-at and commit formatting, problem text), api
(`/api/admin/system/versions`), hook (`useSystemVersions`), components (`SystemScreen`, `VersionTable`). ADMIN only.
Lists service, version, short commit and built time for the environment the BFF runs in; a service on another build
than most is marked "Drift" in words (not only by colour), an unreachable one "Unreachable". X18 adds a feature flags
card (`FlagsSummary`, counts only: total, on, off, with a rule, past removal date) from the flag list the Flags screen
already uses; if that call fails the card says so quietly and the versions stay.

## Email templates and Audit (X18)

`src/features/templates` (route `/email`, ADMIN only; the section was "Email"): list of notification-service templates with
category and languages (`GET /api/admin/templates`), a preview per language (`.../{name}/{locale}`: subject, the HTML in
`<iframe sandbox="">` with no scripts and no same origin, or the plain text; the sample values are in a table, synthetic
only) and "Send test to me" (`POST .../test-send`, no body, no address: the mail goes to the signed-in admin's own verified
address, looked up by notification-service; `ConfirmDialog` first; at most 5 an hour, problem codes in words in
`model/template.ts`). While the flag `admin.email_templates` is off the service answers 404 and the page says so.
`src/features/audit` (route `/audit`, ADMIN only): staff actions from audit-service (`GET /api/admin/audit`, newest first,
filters staff id and permission, "Show older" by cursor); staff shown by opaque id and role only. Reading it is recorded.
Tests `test/templates.test.tsx`, `test/audit.test.tsx`, `test/system.test.tsx`, `test/shell.test.tsx`.

## Help articles and Support inbox (OP08)

`src/features/helpcenter`: model (`helpcenter.ts`: types from `@taxfiller/api-types`, labels, the form check mirroring
admin-service, problem texts), api (`/api/admin/help/articles*`, `/api/admin/support/requests*`), hooks (`useArticles`,
`useInbox`), components (`ArticlesScreen`, `ArticleEditor`, `InboxScreen`, `RequestPanel`). "Help articles" (route
`/help-articles`, ADMIN): every article in both languages with its status, a new draft (address, language, category, title,
plain-text body), edit (address and language stay), publish and unpublish. "Support inbox" (route `/support`, SUPPORT and
ADMIN): requests by status (waiting, answered, closed), oldest first, without text; open one to read the message and the
answers, answer, or close it through `ConfirmDialog`. Accounts are shown by opaque id only. While the flag
`support.help_center` is off the service answers 404 and the page says so. Test `test/helpcenter.test.tsx`.

## Rule packs (CY07)

`src/features/packs` (route `/rule-packs`, ADMIN only): model (`packs.ts`: types from `@taxfiller/api-types`
`AdminPack*`, the allowed transitions, labels, problem texts, base64 of a file), api (`/api/admin/packs*`), hook
(`usePackRegistry`), components (`PacksScreen`, `PendingChanges`, `PackTable`, `PublishForm`). The page lists tax-engine's
pack registry: every registered version with its status, whether the engine serves it now and its open dates; the
pending changes; a form that publishes a released snapshot or an uploaded zip (at most 768 KiB); recent decisions.
Four eyes: on one's own pending change the page shows "Your own request: another admin decides" and only Withdraw (the
engine refuses an own approval with `second_admin_required` too). Status buttons follow the transitions (draft to open
or retired, open to closed or retired, closed to open or retired); dates are entered in UTC. Test `test/packs.test.tsx`.

## Refunds (V40)

`src/features/refunds` (route `/refunds`, ADMIN only: the only role holding `plans.refunds`): model (`refund.ts`: types
`AdminPlanPurchase*` from `@taxfiller/api-types`, the reference check mirroring billing, status words, money and date
formatting, problem texts for lists and for paying), api (`/api/admin/plan-refunds`,
`/api/admin/accounts/{id}/plan-purchases`, `.../{id}/refund-payment`, and `/api/admin/users?email=` for the account id
only), hooks (`usePurchasePages`, `useMarkPaid`), components (`RefundsScreen`, `WaitingRefunds`, `AccountLookup`,
`AccountPurchases`, `PurchaseTable`, `MarkPaidDialog`). Its own section, not part of Users, because SUPPORT uses Users and
may not see or pay refunds, and because the work starts from the list of refunds waiting, not from a person.
"Waiting to be paid back" lists every account's `owed` or `failed` refund, oldest withdrawal first, with "Show more".
"One account's paid plans" finds the account by exact email as Users does (the address stays in component state, never in
the URL; only the account id is shown) and lists its purchases with status, amounts, dates and, once paid, when and the
reference. "Mark as paid" opens `ConfirmDialog` with a required payment reference (letters, digits, `.-_`, at most 64, no
spaces; checked before sending) and reloads both lists after success. Plain words for 409 `no_refund_owed`, 404 (not this
account's purchase, or `billing.withdrawal` off: the lists say the feature is switched off), 400 and an unreachable
service. Ids, amounts, dates and statuses only; never tax data. Test `test/refunds.test.tsx`.

## Firm deletions (V48)

`src/features/firmDeletions` (route `/firm-deletions`, ADMIN and SUPPORT): the requests to delete a firm or a client
group by status (`GET /api/admin/firm-erasures?status=`): times, ids, the export statement, each service's answer, what
stands against it, rows deleted and what was kept. Read only: no button starts, confirms or cancels anything. Ids, codes
and counts only. Test `test/firmDeletions.test.tsx`.
