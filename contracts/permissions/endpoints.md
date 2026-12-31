# Endpoint permissions

<!-- GENERATED from contracts/openapi/*.yaml and the Kotlin controllers by scripts/check-contracts.mjs.
     Do not edit: change the contract (`x-permission`) or the controller and run `pnpm contracts:matrix`. -->

What every operation needs, from `x-permission` in each contract ([rules](README.md#endpoint-matrix)).
"(in person)": the owner only, never a delegate or staff. "Declared in code" is what the Kotlin controller
declares (`pnpm contracts:check` fails when it differs from the contract): `@Requires` (checked before the
handler), `@DecidedInService` (checked in the service, which needs the record from elsewhere or filters a list),
`@NoPermission`, "framework" (served by Spring: actuator, OIDC, form login), "pending" (a later slice builds it),
"not compared" (BFF, document-service).

## accounting-service ([accounting.yaml](../openapi/accounting.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/accounting-profiles` | `accounting.read` | @Requires |
| POST | `/v1/accounting-profiles` | `accounting.write` | @Requires |
| GET | `/v1/accounting-profiles/{id}` | `accounting.read` | @Requires |
| PATCH | `/v1/accounting-profiles/{id}` | `accounting.write` | @Requires |
| POST | `/v1/accounting-profiles/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/accounting-profiles/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/accounting-profiles/{id}/on` | `accounting.read` | @Requires |
| POST | `/v1/accounting-profiles/{id}/erasure` | `client.offboard` | @Requires |
| GET | `/v1/accounting-settings` | `accounting.read` | @Requires |
| PUT | `/v1/accounting-settings` | `firm.manage` | @Requires |
| GET | `/v1/vat/periods` | `accounting.read` | @Requires |
| POST | `/v1/vat/periods` | `accounting.write` | @Requires |
| GET | `/v1/vat/periods/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/vat/periods/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/vat/periods/{id}` | `accounting.write` | @Requires |
| POST | `/v1/vat/periods/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/vat/periods/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/vat/periods/{id}/view` | `accounting.read` | @Requires |
| POST | `/v1/vat/periods/{id}/entries/bulk` | `accounting.write` | @Requires |
| POST | `/v1/vat/periods/{id}/postings` | `accounting.write` | @Requires |
| POST | `/v1/vat/periods/{id}/imports` | `accounting.write` | @Requires |
| GET | `/v1/vat/periods/{id}/snapshots` | `accounting.read` | @Requires |
| GET | `/v1/vat/periods/{id}/snapshots/{revision}/files/{name}` | `accounting.read` | @Requires |
| GET | `/v1/vat/entries` | `accounting.read` | @Requires |
| POST | `/v1/vat/entries` | `accounting.write` | @Requires |
| GET | `/v1/vat/entries/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/vat/entries/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/vat/entries/{id}` | `accounting.write` | @Requires |
| POST | `/v1/vat/entries/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/vat/entries/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/payroll/people` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/people` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/people/{id}` | `accounting.payroll.read` | @Requires |
| DELETE | `/v1/payroll/people/{id}` | `accounting.payroll.write` | @Requires |
| PATCH | `/v1/payroll/people/{id}` | `accounting.payroll.write` | @Requires |
| POST | `/v1/payroll/people/{id}/transitions` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/people/{id}/history` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/contracts` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/contracts` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/contracts/{id}` | `accounting.payroll.read` | @Requires |
| DELETE | `/v1/payroll/contracts/{id}` | `accounting.payroll.write` | @Requires |
| PATCH | `/v1/payroll/contracts/{id}` | `accounting.payroll.write` | @Requires |
| POST | `/v1/payroll/contracts/{id}/amendments` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/contracts/{id}/history` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/absences` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/absences` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/absences/{id}` | `accounting.payroll.read` | @Requires |
| DELETE | `/v1/payroll/absences/{id}` | `accounting.payroll.write` | @Requires |
| PATCH | `/v1/payroll/absences/{id}` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/absences/{id}/history` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/civil-payments` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/civil-payments` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/civil-payments/{id}` | `accounting.payroll.read` | @Requires |
| DELETE | `/v1/payroll/civil-payments/{id}` | `accounting.payroll.write` | @Requires |
| PATCH | `/v1/payroll/civil-payments/{id}` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/civil-payments/{id}/history` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/runs` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/runs` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/runs/{id}` | `accounting.payroll.read` | @Requires |
| DELETE | `/v1/payroll/runs/{id}` | `accounting.payroll.write` | @Requires |
| PATCH | `/v1/payroll/runs/{id}` | `accounting.payroll.write` | @Requires |
| POST | `/v1/payroll/runs/{id}/transitions` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/runs/{id}/history` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/runs/{id}/view` | `accounting.payroll.read` | @Requires |
| POST | `/v1/payroll/runs/{id}/compute` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/runs/{id}/inputs` | `accounting.payroll.read` | @Requires |
| PUT | `/v1/payroll/runs/{id}/inputs/{contractId}` | `accounting.payroll.write` | @Requires |
| GET | `/v1/payroll/runs/{id}/payslips` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/runs/{id}/payslips/{ref}` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/runs/{id}/declarations` | `accounting.payroll.read` | @Requires |
| GET | `/v1/payroll/runs/{id}/snapshots` | `accounting.payroll.read` | @Requires |
| GET | `/v1/books/accounts` | `accounting.read` | @Requires |
| POST | `/v1/books/accounts` | `accounting.write` | @Requires |
| POST | `/v1/books/accounts/start` | `accounting.write` | @Requires |
| GET | `/v1/books/accounts/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/accounts/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/books/accounts/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/accounts/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/accounts/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/books/entries` | `accounting.read` | @Requires |
| POST | `/v1/books/entries` | `accounting.write` | @Requires |
| GET | `/v1/books/entries/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/entries/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/books/entries/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/entries/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/entries/{id}/history` | `accounting.read` | @Requires |
| POST | `/v1/books/entries/{id}/reversal` | `accounting.write` | @Requires |
| GET | `/v1/books/posting-rules` | `accounting.read` | @Requires |
| PUT | `/v1/books/posting-rules/{rule}` | `accounting.write` | @Requires |
| POST | `/v1/books/proposals` | `accounting.write` | @Requires |
| GET | `/v1/books/bank-movements` | `accounting.read` | @Requires |
| POST | `/v1/books/bank-movements` | `accounting.write` | @Requires |
| GET | `/v1/books/bank-movements/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/bank-movements/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/bank-movements/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/bank-movements/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/books/bank-movements/{id}/suggestions` | `accounting.read` | @Requires |
| POST | `/v1/books/bank-movements/{id}/matches` | `accounting.write` | @Requires |
| POST | `/v1/books/bank-movements/{id}/undo` | `accounting.write` | @Requires |
| GET | `/v1/books/assets` | `accounting.read` | @Requires |
| POST | `/v1/books/assets` | `accounting.write` | @Requires |
| GET | `/v1/books/assets/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/assets/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/books/assets/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/assets/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/assets/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/books/assets/{id}/plan` | `accounting.read` | @Requires |
| GET | `/v1/books/months` | `accounting.read` | @Requires |
| POST | `/v1/books/months` | `accounting.write` | @Requires |
| GET | `/v1/books/months/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/months/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/months/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/months/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/books/months/{id}/view` | `accounting.read` | @Requires |
| GET | `/v1/books/months/{id}/snapshots` | `accounting.read` | @Requires |
| GET | `/v1/books/years` | `accounting.read` | @Requires |
| POST | `/v1/books/years` | `accounting.write` | @Requires |
| GET | `/v1/books/years/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/books/years/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/books/years/{id}` | `accounting.write` | @Requires |
| POST | `/v1/books/years/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/books/years/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/books/years/{id}/view` | `accounting.read` | @Requires |
| GET | `/v1/books/years/{id}/snapshots` | `accounting.read` | @Requires |
| GET | `/v1/books/trial-balance` | `accounting.read` | @Requires |
| GET | `/v1/books/ledger` | `accounting.read` | @Requires |
| GET | `/v1/books/open-items` | `accounting.read` | @Requires |
| GET | `/v1/books/year-figures` | `accounting.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |
| GET | `/v1/corporate/years` | `accounting.read` | @Requires |
| POST | `/v1/corporate/years` | `accounting.write` | @Requires |
| GET | `/v1/corporate/years/{id}` | `accounting.read` | @Requires |
| DELETE | `/v1/corporate/years/{id}` | `accounting.write` | @Requires |
| PATCH | `/v1/corporate/years/{id}` | `accounting.write` | @Requires |
| POST | `/v1/corporate/years/{id}/transitions` | `accounting.write` | @Requires |
| GET | `/v1/corporate/years/{id}/history` | `accounting.read` | @Requires |
| GET | `/v1/corporate/years/{id}/view` | `accounting.read` | @Requires |
| POST | `/v1/corporate/years/{id}/compute` | `accounting.write` | @Requires |
| POST | `/v1/corporate/years/{id}/carry` | `accounting.write` | @Requires |
| GET | `/v1/corporate/years/{id}/snapshots` | `accounting.read` | @Requires |
| GET | `/v1/corporate/years/{id}/snapshots/{revision}` | `accounting.read` | @Requires |

## admin-service ([admin.yaml](../openapi/admin.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/flags/snapshot` | none (services only: a client-credentials token with the scope flags:read; flag definitions, no personal data) | not compared |
| GET | `/v1/admin/flags` | `admin.flags.write` | not compared |
| PUT | `/v1/admin/flags/{key}` | `admin.flags.write` | not compared |
| GET | `/v1/admin/flags/{key}/history` | `admin.flags.write` | not compared |
| GET | `/v1/admin/flags/{key}/evaluate` | `admin.flags.write` | not compared |
| GET | `/v1/usage/summary` | `usage.read` | not compared |
| GET | `/v1/usage/daily` | `usage.read` | not compared |
| GET | `/v1/usage/funnel` | `usage.read` | not compared |
| GET | `/v1/help/articles` | none (published help articles: reference text for everyone, no user data) | not compared |
| GET | `/v1/help/articles/{slug}` | none (published help articles: reference text for everyone, no user data) | not compared |
| GET | `/v1/support/requests` | `account.manage` (in person); only the caller's own requests (owner = token `sub`, in person) | not compared |
| POST | `/v1/support/requests` | `account.manage` (in person); the request belongs to the token `sub`, in person | not compared |
| GET | `/v1/support/requests/{id}` | `account.manage` (in person); only the caller's own request (owner = token `sub`, in person) | not compared |
| GET | `/v1/users/me/export` | `account.export` (in person); only the caller's own requests (owner = token `sub`, in person) | not compared |
| GET | `/v1/admin/help/articles` | `help.articles.write` | not compared |
| POST | `/v1/admin/help/articles` | `help.articles.write` | not compared |
| GET | `/v1/admin/help/articles/{id}` | `help.articles.write` | not compared |
| PUT | `/v1/admin/help/articles/{id}` | `help.articles.write` | not compared |
| POST | `/v1/admin/help/articles/{id}/publish` | `help.articles.write` | not compared |
| POST | `/v1/admin/help/articles/{id}/unpublish` | `help.articles.write` | not compared |
| GET | `/v1/admin/support/requests` | `support.inbox` | not compared |
| GET | `/v1/admin/support/requests/{id}` | `support.inbox` | not compared |
| POST | `/v1/admin/support/requests/{id}/replies` | `support.inbox` | not compared |
| POST | `/v1/admin/support/requests/{id}/close` | `support.inbox` | not compared |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | not compared |
| GET | `/version` | none (build identity only; no data) | not compared |

## audit-service ([audit.yaml](../openapi/audit.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/audit/me` | `audit.read.own` | @Requires |
| GET | `/v1/audit/firm` | `audit.read.firm` | @Requires |
| GET | `/v1/audit/admin` | `audit.read.all` | @Requires |
| GET | `/v1/audit/chain/{day}` | `audit.read.all` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## bff (firm and portal) ([bff-firm.yaml](../openapi/bff-firm.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/api/firm/v1/today` | `firm.read`; Each section is filtered by the services with the caller's own permissions and client access. | not compared |
| GET | `/api/firm/v1/triage` | `triage.manage` | not compared |
| GET | `/api/firm/v1/planner` | `job.read` | not compared |
| GET | `/api/firm/v1/reports/{name}` | `report.read` | not compared |
| GET | `/api/firm/v1/reports/{name}/export` | `report.read` | not compared |
| GET | `/api/firm/v1/branding` | `firm.read` | not compared |
| PUT | `/api/firm/v1/branding` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/branding/logo` | `firm.manage` | not compared |
| DELETE | `/api/firm/v1/branding/logo` | `firm.manage` | not compared |
| GET | `/api/firm/v1/capacity/settings` | `report.read` | not compared |
| PUT | `/api/firm/v1/capacity/settings/default` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/capacity/settings/members/{memberId}` | `firm.manage` | not compared |
| GET | `/api/firm/v1/planner/week` | `report.read` | not compared |
| POST | `/api/firm/v1/planner/moves` | `firm.manage` | not compared |
| POST | `/api/firm/v1/job-templates/generate` | `firm.manage` | not compared |
| GET | `/api/firm/v1/service-catalogue` | `client.read` | not compared |
| GET | `/api/firm/v1/service-catalogue/{key}` | `client.read` | not compared |
| POST | `/api/firm/v1/service-catalogue/add` | `firm.manage` | not compared |
| GET | `/api/firm/v1/clients/{id}/service-suggestions` | `client.read` | not compared |
| POST | `/api/firm/v1/job-templates/{id}/start` | `job.write` | not compared |
| POST | `/api/firm/v1/jobs/{id}/document-request` | `job.write` | not compared |
| POST | `/api/firm/v1/deadlines/generate` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/deadlines/decisions` | `firm.manage` | not compared |
| GET | `/api/firm/v1/registration-types` | `job.read` | not compared |
| POST | `/api/firm/v1/registrations/{id}/follow-ups` | `job.write` | not compared |
| GET | `/api/firm/v1/booking/settings` | `job.read` | not compared |
| PUT | `/api/firm/v1/booking/settings` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/booking/hours/{memberId}` | `meeting.write` | not compared |
| GET | `/api/firm/v1/timer` | `time.submit` | not compared |
| DELETE | `/api/firm/v1/timer` | `time.submit` | not compared |
| POST | `/api/firm/v1/timer/start` | `time.submit` | not compared |
| POST | `/api/firm/v1/timer/pause` | `time.submit` | not compared |
| POST | `/api/firm/v1/timer/resume` | `time.submit` | not compared |
| POST | `/api/firm/v1/timer/stop` | `time.submit` | not compared |
| GET | `/api/firm/v1/time-settings` | `job.read` | not compared |
| PUT | `/api/firm/v1/time-settings/rounding` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/time-settings/members/{memberId}` | `firm.manage` | not compared |
| PUT | `/api/firm/v1/time-settings/services/{serviceKey}` | `firm.manage` | not compared |
| GET | `/api/firm/v1/calendar` | `job.read` | not compared |
| POST | `/api/firm/v1/calendar/meetings` | `meeting.write` | not compared |
| GET | `/api/firm/v1/calendar/meetings/{id}` | `job.read` | not compared |
| PUT | `/api/firm/v1/calendar/meetings/{id}` | `meeting.write` | not compared |
| POST | `/api/firm/v1/calendar/meetings/{id}/cancel` | `meeting.write` | not compared |
| POST | `/api/firm/v1/calendar/meetings/{id}/response` | `job.read` | not compared |
| GET | `/api/firm/v1/search` | `firm.read`; insights-service filters every hit by firm and the client_access projection. | not compared |
| GET | `/api/firm/v1/onboarding` | `client.read`; Each list is read with the caller's own token; the services filter by firm and client access. | not compared |
| GET | `/api/firm/v1/clients/{id}/overview` | `client.read` | not compared |
| GET | `/api/firm/v1/clients/{id}/chat` | `mail.read`; conversation-service decides (`mail.read` on the client; a restricted client is its 404); the BFF forwards the token and relays problems unchanged. | not compared |
| POST | `/api/firm/v1/clients/{id}/chat/read` | `mail.read`; conversation-service decides (`mail.read` on the client); the BFF forwards the token and relays problems unchanged. | not compared |
| GET | `/api/firm/v1/entities/{id}/filing-authority` | `client.read` | not compared |
| GET | `/api/firm/v1/clients/{id}/rail` | `client.read` | not compared |
| GET | `/api/firm/v1/clients/{id}/questionnaire` | `client.read` | not compared |
| GET | `/api/firm/v1/settings/public-page` | `firm.read` | not compared |
| PUT | `/api/firm/v1/settings/public-page` | `firm.manage` | not compared |
| POST | `/api/firm/v1/clients/{id}/individual-proposal` | `proposal.write` | not compared |
| POST | `/api/firm/v1/requests/{id}/items/{itemId}/accept` | `job.write` | not compared |
| POST | `/api/firm/v1/requests/{id}/items/{itemId}/reject` | `job.write` | not compared |
| POST | `/api/firm/v1/requests/{id}/items/{itemId}/reopen` | `job.write` | not compared |
| GET | `/api/firm/v1/events` | `firm.read`; Events carry only the member's own scope; the stream is cut off when the token expires. | not compared |
| GET | `/api/firm/v1/firm/acceptances` | `firm.read` | not compared |
| POST | `/api/firm/v1/firm/acceptances` | `firm.manage` | not compared |
| GET | `/api/firm/v1/settings/legal-details` | `firm.read` | not compared |
| PUT | `/api/firm/v1/settings/legal-details` | `firm.manage` | not compared |
| GET | `/api/firm/v1/poas/{id}/text` | `client.read` | not compared |
| GET | `/api/firm/v1/proposals/{id}/consumer-contract` | `client.read` | not compared |
| POST | `/api/firm/v1/proposals/{id}/consumer-contract/settlement` | `proposal.write` | not compared |
| GET | `/api/firm/v1/firm` | `firm.read` | not compared |
| PATCH | `/api/firm/v1/firm` | `firm.manage` | not compared |
| GET | `/api/firm/v1/me` | `firm.read` | not compared |
| GET | `/api/firm/v1/roles` | `firm.read` | not compared |
| GET | `/api/firm/v1/jobs/{id}/checklist` | `firm.read`; work-service decides (`job.read`); passed through with the member's token (GET /v1/checklists/{jobId}). | not compared |
| PUT | `/api/firm/v1/jobs/{id}/checklist` | `firm.read`; work-service decides (`job.write`); a filed job's checklist is 409 `record_locked`. | not compared |
| GET | `/api/firm/v1/template-library` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library` | `firm.read`; work-service decides (`firm.manage`) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| GET | `/api/firm/v1/template-library/fields` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| GET | `/api/firm/v1/template-library/uses` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library/seed` | `firm.read`; work-service decides (`firm.manage`) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library/preview` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| GET | `/api/firm/v1/template-library/{id}` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| PUT | `/api/firm/v1/template-library/{id}` | `firm.read`; work-service decides (`firm.manage`) and answers 404 while `firm.templates` is off; passed through with the member's token. `If-Match` is the current version. | not compared |
| GET | `/api/firm/v1/template-library/{id}/versions/{version}` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library/{id}/archive` | `firm.read`; work-service decides (`firm.manage`) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library/{id}/restore` | `firm.read`; work-service decides (`firm.manage`) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/template-library/{id}/render` | `firm.read`; work-service decides (`firm.read`; every member reads) and answers 404 while `firm.templates` is off; passed through with the member's token. | not compared |
| POST | `/api/firm/v1/jobs/{jobId}/templates/{templateId}/render` | `firm.read`; work-service decides (`job.read`); the job's title, period, service and due date fill the job fields. A message is previewed here, then made as a draft e-mail with the filled text (`draft-mail`). | not compared |
| POST | `/api/firm/v1/jobs/{jobId}/templates/{templateId}/draft-mail` | `firm.read`; work-service fills the template with the job (`job.read`); conversation-service keeps the draft (`mail.send`) and answers the e-mail record, which is not sent. A template that is not a message is 400 `not_a_message`. `Idempotency-Key` is optional (a UUID). | not compared |
| POST | `/api/firm/v1/jobs/{jobId}/templates/{templateId}/apply` | `firm.read`; work-service decides (`job.write`): a task list makes tasks, a checklist adds steps, a request list makes a document request; a filed job is 409 `record_locked`, an archived template 409 `archived`. | not compared |
| POST | `/api/firm/v1/triage-items/{id}/{command}` | `firm.read`; conversation-service decides (`triage.manage`); the BFF forwards the token and relays problems unchanged. | not compared |
| POST | `/api/firm/v1/threads/{id}/{command}` | `firm.read`; conversation-service decides (`mail.read`); the BFF forwards the token and relays problems unchanged. | not compared |
| GET | `/api/firm/v1/inbox/settings` | `firm.read`; conversation-service decides (`firm.read`); every member reads. | not compared |
| PUT | `/api/firm/v1/inbox/settings` | `firm.read`; conversation-service decides (`firm.manage`); the BFF forwards the token and relays a 403 or 404 unchanged. | not compared |
| GET | `/api/firm/v1/mail-settings` | `firm.read`; conversation-service decides (`firm.read`); every member reads. | not compared |
| PUT | `/api/firm/v1/mail-settings` | `firm.read`; conversation-service decides (`firm.manage`); the BFF forwards the token and relays a 403, 404 or 409 unchanged. | not compared |
| POST | `/api/firm/v1/mail-settings/verify` | `firm.read`; conversation-service decides (`firm.manage`) and looks the records up by DNS. | not compared |
| GET | `/api/firm/v1/comments` | `firm.read`; conversation-service asks the record's owner whether the member may read it (404 when not). Mentions are member ids; the client resolves names from the `members` list. | not compared |
| POST | `/api/firm/v1/comments` | `firm.read`; conversation-service decides (`comment.write`); a mention that is not an active member (or not assigned to a restricted client) is 400 `mention_not_allowed`. | not compared |
| GET | `/api/firm/v1/{records}` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| POST | `/api/firm/v1/{records}` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| GET | `/api/firm/v1/{records}/{id}` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| DELETE | `/api/firm/v1/{records}/{id}` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| PATCH | `/api/firm/v1/{records}/{id}` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| POST | `/api/firm/v1/{records}/{id}/transitions` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| POST | `/api/firm/v1/files/{id}/complete` | `firm.read`; document-service decides (`job.write`). The file is created with `POST /files` (the answer carries the pre-signed `upload` address), the bytes are sent there, then this call makes it `to_sort` or `received`; it is idempotent. 422 `size_mismatch`, `unsupported_file_type`, `unreadable_file` or `too_many_pages` turn the file into `rejected`. | not compared |
| GET | `/api/firm/v1/document-types` | none (reference text for everyone signed in; no user or firm data) | not compared |
| GET | `/api/firm/v1/files/sort-queue` | `firm.read`; document-service decides (`client.read`) and answers 404 while the flag `firm.document_sorting` is off for the firm. Files in status `to_sort`, newest first; each carries the rules' best guess in `data.sorting`. | not compared |
| POST | `/api/firm/v1/files/{id}/sort` | `firm.read`; document-service decides (`job.write`). The file is `to_sort`, or `received` with its kind given by the rules; anything else is 409 `transition_not_allowed`. The decision is kept as a labelled example (ids and codes); `learn` also teaches the firm a keyword for the kind (422 `keyword_not_allowed` for a phrase with a long number). | not compared |
| POST | `/api/firm/v1/files/visits` | `firm.read`; document-service decides (`client.read`). Sets the member's last-visit marker; the answer carries the earlier one. | not compared |
| POST | `/api/firm/v1/files/{id}/restore` | `firm.read`; document-service decides (`job.write`); 409 `transition_not_allowed` for a file that is not in the bin. | not compared |
| POST | `/api/firm/v1/files/{id}/confidential` | `firm.read`; document-service decides (`job.write`); a portal contact gets 404. | not compared |
| DELETE | `/api/firm/v1/files/{id}/confidential` | `firm.read`; document-service decides (`job.write`); 409 `confidential_evidence` for a file attached to an AML file. | not compared |
| GET | `/api/firm/v1/files/{id}/versions` | `firm.read`; document-service decides (`client.read`). | not compared |
| POST | `/api/firm/v1/files/{id}/versions` | `firm.read`; document-service decides (`job.write`). The answer carries the pre-signed `upload` address; the bytes are sent there, then `.../versions/{number}/complete` makes the file hold them. | not compared |
| POST | `/api/firm/v1/files/{id}/versions/{number}/complete` | `firm.read`; document-service decides (`job.write`); a refused version changes nothing. | not compared |
| GET | `/api/firm/v1/files/{id}/content` | `firm.read`; document-service decides (`client.read`) and writes the decision record; `Cache-Control private, no-store`. | not compared |
| GET | `/api/firm/v1/files/{id}/versions/{number}/content` | `firm.read`; document-service decides (`client.read`) and writes the decision record. | not compared |
| GET | `/api/firm/v1/files/{id}/statement` | `firm.read`; document-service decides (`client.read`) and writes the decision record; 404 while the flag is off, for a file that holds no statement and for a portal contact. `Cache-Control private, no-store`. | not compared |
| GET | `/api/firm/v1/files/{id}/statement/export` | `firm.read`; document-service decides (`client.read`) and writes the decision record; the CSV (layout `taxfiller.bank-statement.v1`) is passed through as an attachment, never cached. | not compared |
| GET | `/api/firm/v1/bookkeeping/files-index` | `firm.read`; document-service decides (`client.read` on the client, restricted clients 404); layout `taxfiller.file-index.v1`; metadata only. | not compared |
| POST | `/api/firm/v1/bookkeeping/saft-readiness` | `firm.read`; document-service decides (`client.read`) and records it. The answer carries `verify` flags: dates not confirmed by two sources must be checked on nra.bg; engineering reference, not legal advice. Nothing is stored. | not compared |
| GET | `/api/firm/v1/bookkeeping/account-mapping` | `firm.read`; document-service decides (`client.read` on the client, recorded); 404 while the flag is off, for a restricted client and for a portal contact. `ETag` is the mapping version (0 while none). `Cache-Control private, no-store`. | not compared |
| PUT | `/api/firm/v1/bookkeeping/account-mapping` | `firm.read`; document-service decides (`job.write` on the client, recorded); 404 while the flag is off and for a portal contact. | not compared |
| GET | `/api/firm/v1/bookkeeping/journal-imports` | `firm.read`; document-service decides (`client.read` on the client, recorded); previews past their expiry are left out. | not compared |
| POST | `/api/firm/v1/bookkeeping/journal-imports` | `firm.read`; document-service decides (`job.write` on the client, recorded); 404 while the flag is off and for a portal contact. | not compared |
| GET | `/api/firm/v1/bookkeeping/journal-imports/{importId}` | `firm.read`; document-service decides (`client.read` on the import's client, recorded); an expired preview is 404. | not compared |
| DELETE | `/api/firm/v1/bookkeeping/journal-imports/{importId}` | `firm.read`; document-service decides (`job.write` on the client, recorded); a confirmed import never changes (409 `import_confirmed`). | not compared |
| GET | `/api/firm/v1/bookkeeping/journal-imports/{importId}/lines` | `firm.read`; document-service decides (`client.read` on the client, recorded). | not compared |
| POST | `/api/firm/v1/bookkeeping/journal-imports/{importId}/confirm` | `firm.read`; document-service decides (`job.write` on the client, recorded). | not compared |
| GET | `/api/firm/v1/timesheets/{memberId}/{week}` | `firm.read`; work-service decides: a member reads their own week; another member's week needs `time.approve`. | not compared |
| POST | `/api/firm/v1/timesheets/{memberId}/{week}/{action}` | `firm.read`; work-service decides: `submit` is the member's own week (`time.submit`); `approve` and `sendback` need `time.approve`. A week that is not in the right status is 409 `transition_not_allowed`. | not compared |
| GET | `/api/firm/v1/aml-files/{id}/rounds` | `firm.read`; compliance-service decides (`aml.read`). | not compared |
| PUT | `/api/firm/v1/aml-files/{id}/retention` | `firm.read`; compliance-service decides (`aml.approve`, a partner). | not compared |
| PUT | `/api/firm/v1/aml-files/{id}/hold` | `firm.read`; compliance-service decides (`aml.approve`, a partner). | not compared |
| DELETE | `/api/firm/v1/aml-files/{id}/hold` | `firm.read`; compliance-service decides (`aml.approve`, a partner). | not compared |
| PUT | `/api/firm/v1/aml-files/{id}/answers` | `firm.read`; compliance-service decides (`aml.write`); a submitted, approved or rejected file is 409 `record_locked`. | not compared |
| PUT | `/api/firm/v1/aml-files/{id}/checks/{key}` | `firm.read`; compliance-service decides (`aml.write`). A done `reg` check needs the extract's `evidenceDate`; one older than 6 months is 422 `extract_too_old` `[verify]`. The `partner` check is set by approval, not here. | not compared |
| POST | `/api/firm/v1/aml-files/{id}/owners` | `firm.read`; compliance-service decides (`aml.write`); owner details are encrypted at rest and never come back in events or logs. | not compared |
| POST | `/api/firm/v1/aml-files/{id}/documents` | `firm.read`; document-service decides the mark (`job.write`), compliance-service the reference (`aml.write`). | not compared |
| DELETE | `/api/firm/v1/aml-files/{id}/documents/{documentId}` | `firm.read`; compliance-service decides (`aml.write`). | not compared |
| POST | `/api/firm/v1/invoices/{id}/payments` | `firm.read`; billing-service decides (`invoice.issue`). More than is still open is 422 `overpayment`; a draft or paid invoice is 409 `transition_not_allowed`. The bank reference is never card data. | not compared |
| POST | `/api/firm/v1/invoices/{id}/credit-notes` | `firm.read`; billing-service decides (`invoice.credit`). | not compared |
| POST | `/api/firm/v1/invoices/{id}/debit-notes` | `firm.read`; billing-service decides (`invoice.issue`). | not compared |
| POST | `/api/firm/v1/invoices/{id}/remind` | `firm.read`; billing-service decides (`invoice.issue`); the answer is 202 whether or not the client group has portal contacts. | not compared |
| POST | `/api/firm/v1/requests/{id}/remind` | `firm.read`; work-service decides (`job.write`); a request that is not open is 409 `transition_not_allowed`. | not compared |
| GET | `/api/firm/v1/billing-settings` | `firm.read`; billing-service decides (`invoice.read`); its flag `firm.billing` off is 404. | not compared |
| PUT | `/api/firm/v1/billing-settings` | `firm.read`; billing-service decides (`firm.manage`). Fields left out keep their value; the first invoice number is fixed once a number was given (422 `series_started`). | not compared |
| GET | `/api/firm/v1/statement-matching/settings` | `firm.read`; billing-service decides (`invoice.read`); its flag `billing.statement_matching` off is 404. | not compared |
| PUT | `/api/firm/v1/statement-matching/settings` | `firm.read`; billing-service decides (`firm.manage`). Null stops matching new statements. | not compared |
| GET | `/api/firm/v1/statement-imports` | `firm.read`; billing-service decides (`invoice.read`): newest first, at most 100; ids, format and counts only. | not compared |
| POST | `/api/firm/v1/statement-imports/{id}/proposals` | `firm.read`; billing-service decides (`invoice.issue`). | not compared |
| GET | `/api/firm/v1/statement-matches` | `firm.read`; billing-service decides (`invoice.read`); matches of restricted clients the member is not assigned to are left out. | not compared |
| POST | `/api/firm/v1/statement-matches/{id}/confirm` | `firm.read`; billing-service decides (`invoice.issue`). An ambiguous match needs `invoiceId`, one of its candidates (400 `validation_failed`, code `not_candidate`); 409 `transition_not_allowed` when the invoice no longer takes payments or the match is rejected; 422 `overpayment`. | not compared |
| POST | `/api/firm/v1/statement-matches/{id}/reject` | `firm.read`; billing-service decides (`invoice.issue`); a confirmed match is 409 `transition_not_allowed`. | not compared |
| GET | `/api/firm/v1/notifications/preferences` | `firm.read`; notification-service answers for the caller only (`account.manage` on the caller's own settings). | not compared |
| PUT | `/api/firm/v1/notifications/preferences` | `firm.read`; What is left out stays as it is. A locked key, a channel the key does not allow or an unknown key is 400 from notification-service, relayed unchanged. | not compared |
| GET | `/api/firm/v1/notifications/controls` | `firm.read`; notification-service answers for the caller only (`account.manage` on the caller's own settings). | not compared |
| PUT | `/api/firm/v1/notifications/controls/urgent-only` | `firm.read`; notification-service answers for the caller only (`account.manage` on the caller's own settings). | not compared |
| PUT | `/api/firm/v1/notifications/controls/mutes` | `firm.read`; notification-service answers for the caller only (`account.manage` on the caller's own settings). | not compared |
| DELETE | `/api/firm/v1/notifications/controls/mutes/{kind}/{sourceId}` | `firm.read`; notification-service answers for the caller only (`account.manage` on the caller's own settings). | not compared |
| GET | `/api/firm/v1/notifications/firm-defaults` | `firm.read`; The firm is the token's own; notification-service checks `firm.read`. | not compared |
| PUT | `/api/firm/v1/notifications/firm-defaults` | `firm.manage`; A default never changes a member's own choice; `reset: true` drops the firm's default. A locked key has none (400, relayed). | not compared |
| GET | `/api/firm/v1/notifications/devices` | `firm.read`; notification-service answers for the caller only; the push token is never returned. | not compared |
| POST | `/api/firm/v1/notifications/devices` | `firm.read`; notification-service stores the token sealed. | not compared |
| DELETE | `/api/firm/v1/notifications/devices/{id}` | `firm.read`; notification-service: 404 when the id is not one of the caller's devices. | not compared |
| GET | `/api/firm/v1/notifications/inbox` | `firm.read`; notification-service answers for the caller only, with the catalogue text in the caller's language. | not compared |
| POST | `/api/firm/v1/notifications/inbox/{id}/read` | `firm.read`; notification-service: idempotent; 404 when the id is not the caller's. | not compared |
| GET | `/api/firm/v1/access-log` | `firm.read`; audit-service decides (`audit.read.firm`, the partner role only): another firm role is 403, no active firm 404. Entries hold codes and opaque ids, never a name. | not compared |
| GET | `/api/firm/v1/clients/{id}/exports` | `client.offboard`; document-service decides (`client.offboard`); flag `firm.data_protection` off is 404 | not compared |
| POST | `/api/firm/v1/clients/{id}/exports` | `client.offboard`; document-service decides (`client.offboard` on the client group); each service decides its own reads | not compared |
| POST | `/api/firm/v1/client-exports/{id}/link` | `client.offboard`; document-service decides on the export's client group | not compared |
| GET | `/api/firm/v1/firm-exports` | `client.offboard`; document-service decides (`client.offboard`); flags off is 404 | not compared |
| POST | `/api/firm/v1/firm-exports` | `client.offboard`; document-service decides (`client.offboard`, partners); flags `firm.files` and `firm.firm_export` off is 404 | not compared |
| GET | `/api/firm/v1/firm-exports/{id}` | `client.offboard`; document-service decides (`client.offboard`); another firm's export is 404 | not compared |
| POST | `/api/firm/v1/firm-exports/{id}/link` | `client.offboard`; document-service decides on the export | not compared |
| GET | `/api/firm/v1/erasure-requests` | `firm.manage`; identity decides (an active partner); flag `firm.data_erasure` off is 404 | not compared |
| POST | `/api/firm/v1/erasure-requests` | `firm.manage`; identity decides (an active partner, recent sign-in) | not compared |
| POST | `/api/firm/v1/erasure-requests/{id}/confirmation` | `firm.manage`; identity decides (an active partner, recent sign-in) | not compared |
| POST | `/api/firm/v1/erasure-requests/{id}/cancellation` | `firm.manage`; identity decides (an active partner) | not compared |
| GET | `/api/firm/v1/clients/{id}/offboarding` | `client.offboard`; document-service decides first; practice and work decide their own reads | not compared |
| GET | `/api/firm/v1/clients/{id}/retention` | `client.offboard`; document-service decides first; practice decides its own read | not compared |
| PUT | `/api/firm/v1/clients/{id}/entities/{entityId}/retention` | `client.offboard`; document-service decides | not compared |
| GET | `/api/firm/v1/clients/{id}/entities/{entityId}/erasures` | `client.offboard`; document-service decides | not compared |
| POST | `/api/firm/v1/clients/{id}/entities/{entityId}/erasures` | `client.offboard`; document-service decides first; work decides its own reads | not compared |
| GET | `/api/firm/v1/hand-back` | `firm.read`; each service decides and answers only for the caller (`job.read`, `mail.read`) | not compared |
| GET | `/api/firm/v1/penalties` | `firm.read`; tax-engine rule pack data (`GET /v1/{country}/{year}/deadlines`), no user data; the BFF joins each deadline to its fine. A fine amount the pack does not know is null, never invented; `verify` marks an unchecked one. | not compared |
| GET | `/api/firm/v1/workflows` | `firm.read`; Every member of the firm (owner decision 2026-12-18). The kinds are the BFF's record catalogue (the owning service and the statuses of its state machine, labelled in the caller's language); the rules are work-service's `GET /v1/automations` with the member's token. A member without `automation.manage` gets `automations.access: forbidden` and no rules; work-service out of reach is `unavailable`. Ids and codes only. | not compared |
| POST | `/api/firm/v1/proposals/{id}/send` | `firm.read`; practice-service decides (`proposal.write`); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. The proposal is locked once sent (`proposal_sent`). | not compared |
| GET | `/api/firm/v1/proposals/{id}/fee-letter` | `firm.read`; practice-service decides (`client.read` and client access); the BFF forwards the token and relays a 403 or 404 unchanged. | not compared |
| POST | `/api/firm/v1/proposals/{id}/fee-change` | `firm.read`; practice-service decides (`proposal.write`); firm.read is the floor: a firm member. | not compared |
| POST | `/api/firm/v1/portal-access/{id}/invite` | `firm.read`; practice-service decides (`client.write`); the BFF forwards the token and relays a 400, 403, 404, 409 or 503 unchanged. firm.read is the floor: a firm member. | not compared |
| GET | `/api/firm/v1/{records}/{id}/history` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| POST | `/api/firm/v1/{records}/bulk` | `firm.read`; The owning service decides the record-specific permission (for example job.read for jobs, invoice.read for invoices); the BFF forwards the token and relays a 403 or 404 unchanged. firm.read is the floor: a firm member. | not compared |
| GET | `/api/portal/v1/home` | `portal.read` | not compared |
| POST | `/api/portal/v1/return/start` | `case.manage` (in person) | not compared |
| GET | `/api/portal/v1/return/progress` | `case.read` | not compared |
| GET | `/api/portal/v1/return/interview` | `case.read` | not compared |
| PUT | `/api/portal/v1/return/answers/{key}` | `case.write` | not compared |
| GET | `/api/portal/v1/return/review` | `case.read` | not compared |
| POST | `/api/portal/v1/return/submit` | `case.manage` (in person) | not compared |
| GET | `/api/portal/v1/journey` | `portal.read` | not compared |
| GET | `/api/portal/v1/poas` | `portal.read` | not compared |
| GET | `/api/portal/v1/news-consent` | `portal.read` | not compared |
| PUT | `/api/portal/v1/news-consent` | `portal.read` | not compared |
| GET | `/api/portal/v1/notifications` | `account.manage` (in person) | not compared |
| POST | `/api/portal/v1/notifications/{id}/read` | `account.manage` (in person) | not compared |
| GET | `/api/portal/v1/notifications/catalogue` | `account.manage` (in person) | not compared |
| GET | `/api/portal/v1/return/documents` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/dont-have` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/later` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/reopen` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/ask` | `portal.message` | not compared |
| GET | `/api/portal/v1/return` | `case.read` | not compared |
| POST | `/api/portal/v1/return/approve` | `case.write` | not compared |
| POST | `/api/portal/v1/return/question` | `portal.message` | not compared |
| POST | `/api/portal/v1/return/paid` | `case.manage` (in person) | not compared |
| GET | `/api/portal/v1/branding` | `portal.read` | not compared |
| GET | `/api/portal/v1/entities` | `portal.read` | not compared |
| GET | `/api/portal/v1/requests` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/upload` | `portal.upload` | not compared |
| POST | `/api/portal/v1/requests/{id}/items/{itemId}/upload/complete` | `portal.upload` | not compared |
| POST | `/api/portal/v1/approvals/{id}` | `portal.approve` | not compared |
| GET | `/api/portal/v1/proposals` | `portal.read` | not compared |
| GET | `/api/portal/v1/proposals/{id}` | `portal.read` | not compared |
| GET | `/api/portal/v1/proposals/{id}/fee-letter` | `portal.read` | not compared |
| GET | `/api/portal/v1/fee-letters` | `portal.read` | not compared |
| POST | `/api/portal/v1/proposals/{id}/accept` | `portal.sign` | not compared |
| GET | `/api/portal/v1/proposals/{id}/contract` | `portal.read` | not compared |
| POST | `/api/portal/v1/proposals/{id}/withdrawal` | `portal.sign` | not compared |
| POST | `/api/portal/v1/proposals/{id}/decline` | `portal.sign` | not compared |
| POST | `/api/portal/v1/poas/{id}/approve` | `portal.sign` | not compared |
| POST | `/api/portal/v1/poas/{id}/withdraw` | `portal.sign` | not compared |
| GET | `/api/portal/v1/poas/{id}/copy` | `portal.read` | not compared |
| GET | `/api/portal/v1/booking/slots` | `portal.message` | not compared |
| GET | `/api/portal/v1/booking/meetings` | `portal.message` | not compared |
| POST | `/api/portal/v1/booking/meetings` | `portal.message` | not compared |
| POST | `/api/portal/v1/booking/meetings/{id}/reschedule` | `portal.message` | not compared |
| POST | `/api/portal/v1/booking/meetings/{id}/cancel` | `portal.message` | not compared |
| GET | `/api/portal/v1/meetings` | `portal.read` | not compared |
| POST | `/api/portal/v1/meetings` | `portal.message` | not compared |
| POST | `/api/portal/v1/meetings/{id}/transitions` | `portal.message` | not compared |
| GET | `/api/portal/v1/invoices` | `portal.read` | not compared |
| GET | `/api/portal/v1/invoices/{id}` | `portal.read` | not compared |
| POST | `/api/portal/v1/invoices/{id}/pay` | `portal.pay` | not compared |
| POST | `/api/portal/v1/invoices/{id}/charges` | `portal.pay` | not compared |
| GET | `/api/portal/v1/invoices/{id}/attempts` | `portal.read` | not compared |
| GET | `/api/portal/v1/payment-methods` | `portal.read` | not compared |
| POST | `/api/portal/v1/payment-methods` | `portal.pay` | not compared |
| DELETE | `/api/portal/v1/payment-methods/{id}` | `portal.pay` | not compared |
| GET | `/api/portal/v1/messages` | `portal.read` | not compared |
| POST | `/api/portal/v1/messages` | `portal.message` | not compared |
| GET | `/api/portal/v1/chat` | `portal.read` | not compared |
| POST | `/api/portal/v1/chat/read` | `portal.read` | not compared |
| GET | `/api/portal/v1/events` | `portal.read`; Only `chat.changed` and (AF58) `request.changed` (the request id; a line changed state) of the client groups the contact has an active portal access to (read when the stream opens); the stream is cut off when the token expires. | not compared |
| GET | `/api/portal/v1/away` | `portal.read` | not compared |
| GET | `/api/portal/v1/feedback/prompt` | `portal.read` | not compared |
| PUT | `/api/portal/v1/feedback/{id}` | `portal.message` | not compared |
| GET | `/api/portal/v1/documents` | `portal.read` | not compared |
| POST | `/api/portal/v1/changes` | `portal.upload` | not compared |
| GET | `/api/portal/v1/colleagues` | `portal.colleagues` | not compared |
| POST | `/api/portal/v1/colleagues` | `portal.colleagues` | not compared |
| GET | `/api/portal/v1/account` | `portal.read` | not compared |
| GET | `/api/firm/v1/accounting-profiles` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/accounting-profiles` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/accounting-profiles/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| PATCH | `/api/firm/v1/accounting-profiles/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/accounting-profiles/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/accounting-profiles/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/accounting-profiles/{id}/on` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/accounting-settings` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| PUT | `/api/firm/v1/accounting-settings` | `firm.manage`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| DELETE | `/api/firm/v1/vat/periods/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| PATCH | `/api/firm/v1/vat/periods/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods/{id}/view` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods/{id}/entries/bulk` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods/{id}/postings` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods/{id}/imports` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods/{id}/snapshots` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/periods/{id}/snapshots/{revision}/files/{name}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/entries` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/entries` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/entries/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| DELETE | `/api/firm/v1/vat/entries/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| PATCH | `/api/firm/v1/vat/entries/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/entries/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/entries/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/due/{period}` | `firm.read`; Rule pack data, no firm data; every member of a firm. | not compared |
| GET | `/api/firm/v1/vat/layout` | `firm.read`; Rule pack data, no firm data; every member of a firm. | not compared |
| GET | `/api/firm/v1/vat/months` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/vat/months/{period}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| POST | `/api/firm/v1/vat/periods/{id}/imports/preview` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.accounting` is off. | not compared |
| GET | `/api/firm/v1/payroll/layout` | `firm.read`; Rule pack data, no firm data; every member of a firm. | not compared |
| GET | `/api/firm/v1/payroll/due/{period}` | `firm.read`; Rule pack data, no firm data; every member of a firm. | not compared |
| GET | `/api/firm/v1/payroll/months` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/months/{period}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. The profiles need `accounting.read`. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/comparison` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/people` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/people` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/people/{id}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/payroll/people/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/payroll/people/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/people/{id}/transitions` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/people/{id}/history` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/contracts` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/contracts` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/contracts/{id}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/payroll/contracts/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/payroll/contracts/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/contracts/{id}/amendments` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/contracts/{id}/history` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/absences` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/absences` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/absences/{id}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/payroll/absences/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/payroll/absences/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/absences/{id}/history` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/civil-payments` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/civil-payments` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/civil-payments/{id}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/payroll/civil-payments/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/payroll/civil-payments/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/civil-payments/{id}/history` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/runs` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/payroll/runs/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/payroll/runs/{id}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/runs/{id}/transitions` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/history` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/view` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/payroll/runs/{id}/compute` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/inputs` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| PUT | `/api/firm/v1/payroll/runs/{id}/inputs/{contractId}` | `accounting.payroll.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/payslips` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/payslips/{ref}` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/declarations` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/payroll/runs/{id}/snapshots` | `accounting.payroll.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.payroll` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/corporate/years` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| POST | `/api/firm/v1/corporate/years` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/years/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| DELETE | `/api/firm/v1/corporate/years/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| PATCH | `/api/firm/v1/corporate/years/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| POST | `/api/firm/v1/corporate/years/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/years/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/years/{id}/view` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| POST | `/api/firm/v1/corporate/years/{id}/compute` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| POST | `/api/firm/v1/corporate/years/{id}/carry` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/years/{id}/snapshots` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/years/{id}/snapshots/{revision}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.corporate_tax` is off. | not compared |
| GET | `/api/firm/v1/corporate/layout` | `firm.read`; Rule pack data, no firm data; every member of a firm. | not compared |
| POST | `/api/firm/v1/corporate/advances` | `firm.read`; A calculation on figures the member sends; no firm data is read and nothing is stored. | not compared |
| POST | `/api/firm/v1/corporate/withholding` | `firm.read`; A calculation on figures the member sends; no firm data is read and nothing is stored. | not compared |
| POST | `/api/firm/v1/corporate/size` | `firm.read`; A calculation on figures the member sends; no firm data is read and nothing is stored. | not compared |
| GET | `/api/firm/v1/books/accounts` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/accounts` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/accounts/start` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/accounts/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/accounts/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/books/accounts/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/accounts/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/accounts/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/entries` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/entries` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/entries/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/entries/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/books/entries/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/entries/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/entries/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/entries/{id}/reversal` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/posting-rules` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| PUT | `/api/firm/v1/books/posting-rules/{rule}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/proposals` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/bank-movements` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/bank-movements/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/bank-movements/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/bank-movements/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/bank-movements/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/bank-movements/{id}/suggestions` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/bank-movements/{id}/matches` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/bank-movements/{id}/undo` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/assets` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/assets` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/assets/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/assets/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/books/assets/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/assets/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/assets/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/assets/{id}/plan` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/months` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/months` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/months/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/months/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/months/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/months/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/months/{id}/view` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/months/{id}/snapshots` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/years` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/years` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/years/{id}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| DELETE | `/api/firm/v1/books/years/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| PATCH | `/api/firm/v1/books/years/{id}` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/years/{id}/transitions` | `accounting.write`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/years/{id}/history` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/years/{id}/view` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/years/{id}/snapshots` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/trial-balance` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/ledger` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/open-items` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/year-figures` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| POST | `/api/firm/v1/books/bank-statements` | `accounting.write`; accounting-service decides on the client group and records the decision, document-service decides on reading the file (`client.read`); 404 while a flag is off. | not compared |
| GET | `/api/firm/v1/books/chart` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/companies/{entityId}/months/{period}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/firm-months/{period}` | `accounting.read`; accounting-service decides on the client group and records the decision; 404 while the flag `firm.bookkeeping` (or `firm.accounting`) is off. | not compared |
| GET | `/api/firm/v1/books/asset-categories` | none (rule pack data for a signed-in member of a firm; nothing about a company) | not compared |

## tax-filler BFF ([bff.yaml](../openapi/bff.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | none (liveness or readiness probe; no data) | not compared |
| GET | `/api/v1/health/deep` | none (liveness or readiness probe; no data) | not compared |
| GET | `/api/v1/flags` | none (client flag values; the same for everyone in a segment, no stored user data) | not compared |
| GET | `/api/v1/legal` | none (public: lists the legal documents in force and their versions; no account data) | not compared |
| GET | `/api/v1/legal/{document}` | none (public: the text of a legal document in force, the same for everyone; no account data) | not compared |
| POST | `/api/v1/estimate` | none (anonymous: public estimate without an account; nothing stored) | not compared |
| POST | `/api/analytics/view` | none (anonymous: counts a screen by its template; no person, session or address is passed on) | not compared |
| GET | `/api/v1/home` | `case.read` | not compared |
| GET | `/api/v1/auth/login` | none (anonymous: starts the sign-in redirect) | not compared |
| GET | `/api/v1/auth/callback` | none (anonymous: finishes the sign-in redirect) | not compared |
| POST | `/api/v1/auth/logout` | none (ends the caller's own session) | not compared |
| POST | `/api/v1/auth/register` | none (anonymous: relays registration to identity-service) | not compared |
| POST | `/api/v1/auth/client-claims/accept` | none (anonymous: relays the claim to identity-service, where the mailed single-use code is the proof) | not compared |
| POST | `/api/v1/auth/verify-email` | none (anonymous: the e-mail link token is the proof) | not compared |
| POST | `/api/v1/auth/password-reset/requests` | none (anonymous: always answers the same) | not compared |
| POST | `/api/v1/auth/password-reset/confirm` | none (anonymous: the reset link token is the proof) | not compared |
| GET | `/api/v1/me` | none (the caller's own session (who is signed in, CSRF token); no stored user data) | not compared |
| GET | `/api/v1/bootstrap` | none (the caller's own session and the same answers the separate endpoints give the same caller; no further data) | not compared |
| GET | `/api/v1/jurisdictions` | none (rule pack data (countries, years, currency); no user data. A session is needed, no permission) | not compared |
| GET | `/api/v1/jurisdictions/{country}/{year}/ui` | none (rule pack data (texts); no user data. A session is needed, no permission) | not compared |
| GET | `/api/v1/jurisdictions/{country}/{year}/obligation-questions` | none (rule pack data (questions); no user data. A session is needed, no permission) | not compared |
| POST | `/api/v1/jurisdictions/{country}/{year}/obligations` | none (stateless computation on the request body; nothing is stored or read. A session is needed, no permission) | not compared |
| GET | `/api/v1/jurisdictions/{country}/{year}/advance-tax/layout` | none (rule pack data (kinds of income, dates); no user data. A session is needed, no permission) | not compared |
| POST | `/api/v1/jurisdictions/{country}/{year}/advance-tax` | none (stateless computation on the request body; nothing is stored or read. A session is needed, no permission) | not compared |
| GET | `/api/v1/document-types` | none (reference text for everyone signed in; no user or firm data) | not compared |
| GET | `/api/v1/cases` | `case.read` | not compared |
| POST | `/api/v1/cases` | `case.manage` (in person) | not compared |
| GET | `/api/v1/cases/{id}` | `case.read` | not compared |
| DELETE | `/api/v1/cases/{id}` | `case.manage` (in person) | not compared |
| GET | `/api/v1/cases/{id}/interview` | `case.read` | not compared |
| PUT | `/api/v1/cases/{id}/answers/{key}` | `case.write` | not compared |
| GET | `/api/v1/cases/{id}/documents` | `document.read` | not compared |
| POST | `/api/v1/cases/{id}/documents` | `document.upload` | not compared |
| GET | `/api/v1/cases/{id}/documents/required` | `document.read` | not compared |
| GET | `/api/v1/cases/{id}/documents/{documentId}` | `document.read` | not compared |
| DELETE | `/api/v1/cases/{id}/documents/{documentId}` | `case.write` + `document.upload` | not compared |
| POST | `/api/v1/cases/{id}/documents/{documentId}/complete` | `document.upload` | not compared |
| GET | `/api/v1/cases/{id}/documents/{documentId}/pages/{file}` | `document.read` | not compared |
| GET | `/api/v1/cases/{id}/proposals/{documentId}` | `document.read` | not compared |
| POST | `/api/v1/cases/{id}/proposals/{documentId}/confirm` | `case.write` + `document.upload` | not compared |
| POST | `/api/v1/cases/{id}/documents/broker-csv` | `document.upload` | not compared |
| GET | `/api/v1/documents/broker-csv/template` | none (Column names only, no data) | not compared |
| POST | `/api/v1/cases/{id}/proposals/confirm-many` | `case.write` + `document.upload` | not compared |
| GET | `/api/v1/cases/{id}/documents/fields/{docType}` | `document.read` | not compared |
| GET | `/api/v1/cases/{id}/documents/{documentId}/values` | `document.read` | not compared |
| GET | `/api/v1/cases/{id}/documents/{documentId}/text` | `document.read` | not compared |
| POST | `/api/v1/cases/{id}/documents/{documentId}/manual` | `case.write` + `document.upload` | not compared |
| PUT | `/api/v1/cases/{id}/documents/{documentId}/placement` | `case.write` + `document.upload` | not compared |
| GET | `/api/v1/cases/{id}/details` | `case.read`; `?reveal=egn` also needs `case.personal.reveal` (in person) | not compared |
| PUT | `/api/v1/cases/{id}/details` | `case.write` | not compared |
| GET | `/api/v1/cases/{id}/missing` | `case.read` | not compared |
| GET | `/api/v1/cases/{id}/review` | `case.read` | not compared |
| POST | `/api/v1/cases/{id}/prepare` | `filing.prepare` | not compared |
| GET | `/api/v1/cases/{id}/document-requests` | `case.read` | not compared |
| POST | `/api/v1/cases/{id}/document-requests` | `filing.prepare` | not compared |
| POST | `/api/v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss` | `document.upload` | not compared |
| POST | `/api/v1/cases/{id}/document-requests/{requestId}/cancel` | `filing.prepare` | not compared |
| GET | `/api/v1/cases/{id}/history` | `case.read` | not compared |
| GET | `/api/v1/cases/{id}/versions/{from}/compare/{to}` | `case.read` | not compared |
| POST | `/api/v1/cases/{id}/restore` | `case.write` | not compared |
| POST | `/api/v1/cases/{id}/mark-filed` | `case.write` + `filing.submit` (in person); filing.submit is in person: an acting accountant gets 403 `owner_in_person_required` | not compared |
| POST | `/api/v1/cases/{id}/corrections` | `filing.prepare` | not compared |
| GET | `/api/v1/cases/{id}/correction` | `case.read` | not compared |
| POST | `/api/v1/cases/{id}/send-to-client` | `case.write` + `filing.prepare` | not compared |
| POST | `/api/v1/cases/{id}/approve` | `case.write` + `filing.approve` (in person) | not compared |
| POST | `/api/v1/cases/{id}/send-back` | `case.write` + `filing.approve` (in person) | not compared |
| GET | `/api/v1/cases/{id}/preparations/{preparationId}/form.pdf` | `filing.prepare` | not compared |
| GET | `/api/admin/auth/login` | none (anonymous: starts the admin sign-in redirect) | not compared |
| GET | `/api/admin/auth/callback` | none (anonymous: finishes the admin sign-in redirect) | not compared |
| GET | `/api/admin/me` | none (the admin session's own identity and CSRF token) | not compared |
| POST | `/api/admin/auth/logout` | none (ends the caller's own admin session) | not compared |
| GET | `/api/admin/flags` | `admin.flags.write` | not compared |
| PUT | `/api/admin/flags/{key}` | `admin.flags.write` | not compared |
| GET | `/api/admin/flags/{key}/history` | `admin.flags.write` | not compared |
| GET | `/api/admin/flags/{key}/evaluate` | `admin.flags.write` | not compared |
| GET | `/api/admin/users` | `admin.users.read` | not compared |
| GET | `/api/admin/users/{id}/sessions` | `admin.users.read` | not compared |
| PUT | `/api/admin/users/{id}/roles` | `admin.users.roles` | not compared |
| POST | `/api/admin/users/{id}/{action}` | `admin.users.read` | not compared |
| GET | `/api/admin/accountants` | `admin.users.read` | not compared |
| POST | `/api/admin/accountants/{userId}/{decision}` | `admin.users.roles` | not compared |
| POST | `/api/admin/break-glass` | `breakglass.request` | not compared |
| GET | `/api/admin/break-glass/mine` | `breakglass.request` | not compared |
| GET | `/api/admin/break-glass/pending` | `breakglass.approve` | not compared |
| GET | `/api/admin/break-glass/active` | `breakglass.request` | not compared |
| POST | `/api/admin/break-glass/{id}/open` | `breakglass.request` | not compared |
| POST | `/api/admin/break-glass/{id}/end` | `breakglass.request` | not compared |
| POST | `/api/admin/break-glass/{id}/{decision}` | `breakglass.approve` | not compared |
| GET | `/api/admin/break-glass/{id}/cases` | `case.read` | not compared |
| GET | `/api/admin/break-glass/{id}/cases/{caseId}` | `case.read` | not compared |
| GET | `/api/admin/break-glass/{id}/cases/{caseId}/answers` | `case.read` | not compared |
| GET | `/api/admin/break-glass/{id}/cases/{caseId}/documents` | `document.read` | not compared |
| GET | `/api/admin/usage/summary` | `usage.read` | not compared |
| GET | `/api/admin/usage/daily` | `usage.read` | not compared |
| GET | `/api/admin/usage/funnel` | `usage.read` | not compared |
| GET | `/api/v1/account/sessions` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/account/sessions/{id}` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/sessions/sign-out-everywhere` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/sessions/sign-out-others` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/reauthentication` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/password` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/email-change` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/email-change/confirm` | `account.manage` (in person) | not compared |
| GET | `/api/v1/account/phone` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/account/phone` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/account/phone` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/phone/code` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/phone/confirm` | `account.manage` (in person) | not compared |
| GET | `/api/v1/accountant/profile` | `account.manage` (in person) | not compared |
| POST | `/api/v1/accountant/profile` | `account.manage` (in person) | not compared |
| GET | `/api/v1/accountant/profile/acceptances` | `account.manage` (in person) | not compared |
| POST | `/api/v1/accountant/profile/acceptances` | `account.manage` (in person) | not compared |
| GET | `/api/v1/me/tier` | `account.manage` (in person) | not compared |
| POST | `/api/v1/me/tier/upgrade` | `account.manage` (in person) | not compared |
| POST | `/api/v1/me/tier/downgrade` | `account.manage` (in person) | not compared |
| GET | `/api/v1/account/email` | `account.manage` (in person) | not compared |
| GET | `/api/v1/account/consents` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/consents` | `account.manage` (in person) | not compared |
| GET | `/api/v1/account/sign-in-methods` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/sign-in-methods/google` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/account/sign-in-methods/google` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/deletion` | `account.delete` (in person) | not compared |
| POST | `/api/v1/account/deletion/reauthentication` | `account.delete` (in person) | not compared |
| GET | `/api/v1/account/export` | `account.export` (in person) | not compared |
| GET | `/api/v1/account/data-access` | `audit.read.own` | not compared |
| GET | `/api/v1/plans` | `account.manage` (in person) | not compared |
| GET | `/api/v1/plans/{key}/terms/{version}` | `account.manage` (in person) | not compared |
| GET | `/api/v1/plan-purchases/closing-check` | `account.manage` (in person) | not compared |
| GET | `/api/v1/plan-purchases/{id}/confirmation` | `account.manage` (in person) | not compared |
| POST | `/api/v1/plan-purchases/{id}/termination` | `account.manage` (in person) | not compared |
| GET | `/api/v1/plan-purchases` | `account.manage` (in person) | not compared |
| POST | `/api/v1/plan-purchases` | `account.manage` (in person) | not compared |
| POST | `/api/v1/plan-purchases/{id}/checkout` | `account.manage` (in person) | not compared |
| POST | `/api/v1/plan-purchases/{id}/withdrawal` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/preferences` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/notifications/preferences` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/email-preferences` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/notifications/email-preferences` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/preferences/texts` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/notifications/preferences/texts` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/controls` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/notifications/controls/urgent-only` | `account.manage` (in person) | not compared |
| PUT | `/api/v1/notifications/controls/mutes` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/notifications/controls/mutes/{kind}/{sourceId}` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/devices` | `account.manage` (in person) | not compared |
| POST | `/api/v1/notifications/devices` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/notifications/devices/{id}` | `account.manage` (in person) | not compared |
| GET | `/api/v1/notifications/inbox` | `account.manage` (in person) | not compared |
| POST | `/api/v1/notifications/inbox/{id}/read` | `account.manage` (in person) | not compared |
| GET | `/api/v1/delegations` | `grant.read.own` | not compared |
| POST | `/api/v1/delegations/invitations` | `grant.create` (in person) | not compared |
| DELETE | `/api/v1/delegations/invitations/{id}` | `grant.create` (in person) | not compared |
| POST | `/api/v1/delegations/invitations/accept` | `grant.accept` (in person) | not compared |
| POST | `/api/v1/firm-invitations/accept` | `firm.join` (in person) | not compared |
| POST | `/api/v1/portal-invitations/accept` | `firm.join` (in person) | not compared |
| GET | `/api/v1/portal-branding/{firmId}` | none (anonymous: a firm's public face (name, colour, logo) for its invitation landing; no client data) | not compared |
| GET | `/api/v1/firms/{slug}` | none (anonymous: a firm's open public page (texts, live services, default fees, branding); no client data) | not compared |
| GET | `/api/v1/firms/by-id/{firmId}` | none (anonymous: the address (slug) of a firm's open public page; nothing else) | not compared |
| POST | `/api/v1/firms/{slug}/sign-up` | none (anonymous: relays registration to identity-service with the page as its origin) | not compared |
| POST | `/api/v1/firms/{slug}/join` | `firm.join` (in person) | not compared |
| GET | `/api/v1/me/firms` | `account.manage` (in person) | not compared |
| POST | `/api/v1/me/active-firm` | `account.manage` (in person) | not compared |
| GET | `/api/v1/workspaces` | `account.manage` (in person) | not compared |
| POST | `/api/v1/workspaces/switch-back` | none (drops the caller's own acting context in the BFF session; touches no stored user data) | not compared |
| GET | `/api/v1/workspaces/{id}` | `account.manage` (in person) | not compared |
| GET | `/api/v1/workspaces/{id}/slots` | `slots.read` | not compared |
| GET | `/api/v1/workspaces/{id}/clients` | `workspace.read` | not compared |
| POST | `/api/v1/workspaces/{id}/clients` | `client.create` | not compared |
| POST | `/api/v1/workspaces/{id}/clients/{taxpayerId}/invite` | `client.invite` | not compared |
| POST | `/api/v1/workspaces/{id}/clients/{taxpayerId}/archive` | `client.archive` | not compared |
| POST | `/api/v1/workspaces/{id}/clients/{taxpayerId}/unarchive` | `client.archive` | not compared |
| POST | `/api/v1/workspaces/{id}/clients/{taxpayerId}/switch` | `workspace.read` | not compared |
| GET | `/api/v1/workspaces/{id}/clients/{taxpayerId}/export` | `workspace.read` | not compared |
| POST | `/api/v1/cases/{id}/handoff` | `document.upload` | not compared |
| POST | `/api/v1/cases/{id}/approval-link` | `client.invite`; decided by identity-service on the own token: a member of the solo workspace (`owner`, `preparer`) | not compared |
| GET | `/api/v1/cases/{id}/approval-links` | `workspace.read`; decided by identity-service on the own token | not compared |
| POST | `/api/v1/calendar/rsvp` | none (anonymous: relays to work-service, where the signed link token mailed to the invited person is the proof) | not compared |
| POST | `/api/v1/email/unsubscribe/view` | none (anonymous: relays to notification-service, where the signed unsubscribe token naming account and category is the proof) | not compared |
| POST | `/api/v1/email/unsubscribe` | none (anonymous: relays to notification-service, where the signed unsubscribe token naming account and category is the proof) | not compared |
| POST | `/api/v1/approval-links/open` | none (anonymous: relays to identity-service, where the mailed link token is the proof) | not compared |
| POST | `/api/v1/approval-links/code` | none (anonymous: the link token is the proof; the code goes only to the client's own address) | not compared |
| POST | `/api/v1/approval-links/verify` | none (anonymous: the link token and the mailed code are the two proofs) | not compared |
| GET | `/api/v1/approval-links/case` | `case.read`; decided by filing-service on the approval token | not compared |
| POST | `/api/v1/approval-links/decision` | `filing.approve` (in person); decided by filing-service on the approval token | not compared |
| POST | `/api/v1/handoff/redeem` | `document.upload` | not compared |
| DELETE | `/api/v1/delegations/{id}` | `grant.revoke`; decided by identity-service per record (the accountant holding the grant may end it too) | not compared |
| GET | `/api/v1/clients` | `grant.read.own` | not compared |
| POST | `/api/v1/clients/{grantId}/session` | `grant.use` | not compared |
| DELETE | `/api/v1/clients/{grantId}/session` | none (drops the caller's own acting context in the BFF session; touches no stored user data) | not compared |
| GET | `/api/admin/packs` | `admin.rulepacks.publish` | not compared |
| POST | `/api/admin/packs/releases` | `admin.rulepacks.publish` | not compared |
| POST | `/api/admin/packs/uploads` | `admin.rulepacks.publish` | not compared |
| POST | `/api/admin/packs/{packId}/status` | `admin.rulepacks.publish` | not compared |
| POST | `/api/admin/packs/changes/{changeId}/{decision}` | `admin.rulepacks.publish` | not compared |
| GET | `/api/admin/templates` | `admin.templates.read` | not compared |
| GET | `/api/admin/templates/{name}/{locale}` | `admin.templates.read` | not compared |
| POST | `/api/admin/templates/{name}/{locale}/test-send` | `admin.templates.send` | not compared |
| GET | `/api/v1/help/articles` | none (published help articles: reference text for everyone signed in, no user data) | not compared |
| GET | `/api/v1/help/articles/{slug}` | none (published help articles: reference text for everyone signed in, no user data) | not compared |
| GET | `/api/v1/support/requests` | `account.manage` (in person) | not compared |
| POST | `/api/v1/support/requests` | `account.manage` (in person) | not compared |
| GET | `/api/v1/support/requests/{id}` | `account.manage` (in person) | not compared |
| GET | `/api/admin/help/articles` | `help.articles.write` | not compared |
| POST | `/api/admin/help/articles` | `help.articles.write` | not compared |
| GET | `/api/admin/help/articles/{id}` | `help.articles.write` | not compared |
| PUT | `/api/admin/help/articles/{id}` | `help.articles.write` | not compared |
| POST | `/api/admin/help/articles/{id}/publish` | `help.articles.write` | not compared |
| POST | `/api/admin/help/articles/{id}/unpublish` | `help.articles.write` | not compared |
| GET | `/api/admin/support/requests` | `support.inbox` | not compared |
| GET | `/api/admin/support/requests/{id}` | `support.inbox` | not compared |
| POST | `/api/admin/support/requests/{id}/replies` | `support.inbox` | not compared |
| POST | `/api/admin/support/requests/{id}/close` | `support.inbox` | not compared |
| GET | `/api/admin/audit` | `audit.read.all` | not compared |
| GET | `/api/admin/firm-erasures` | `admin.users.read` | not compared |
| GET | `/api/admin/firm-erasures/{id}` | `admin.users.read` | not compared |
| GET | `/api/admin/plan-refunds` | `plans.refunds` | not compared |
| GET | `/api/admin/accounts/{accountId}/plan-purchases` | `plans.refunds` | not compared |
| POST | `/api/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment` | `plans.refunds` | not compared |
| GET | `/api/admin/system/versions` | `admin.system.versions` | not compared |
| GET | `/version` | none (build identity only; no data) | not compared |

## billing-service ([billing.yaml](../openapi/billing.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/invoices` | `invoice.read` | @Requires |
| POST | `/v1/invoices` | `invoice.issue` | @Requires |
| GET | `/v1/invoices/{id}` | `invoice.read` | @Requires |
| DELETE | `/v1/invoices/{id}` | `invoice.issue` | @Requires |
| PATCH | `/v1/invoices/{id}` | `invoice.issue` | @Requires |
| POST | `/v1/invoices/{id}/transitions` | `invoice.issue`; the service also checks per transition: credit needs invoice.credit | @Requires |
| POST | `/v1/invoices/{id}/credit-notes` | `invoice.credit` | @Requires |
| POST | `/v1/invoices/{id}/debit-notes` | `invoice.issue` | @Requires |
| GET | `/v1/invoices/{id}/history` | `invoice.read` | @Requires |
| POST | `/v1/invoices/{id}/payments` | `invoice.issue` | @Requires |
| POST | `/v1/invoices/{id}/remind` | `invoice.issue` | @Requires |
| GET | `/v1/invoices/{id}/refunds` | `invoice.read` | @Requires |
| POST | `/v1/invoices/{id}/refunds` | `invoice.credit` | @Requires |
| GET | `/v1/payments` | `invoice.read` | @Requires |
| GET | `/v1/invoice-totals` | `invoice.read` | @Requires |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |
| GET | `/v1/portal/invoices` | `portal.read` | @DecidedInService |
| GET | `/v1/portal/invoices/{id}` | `portal.read` | @Requires |
| POST | `/v1/portal/invoices/{id}/checkout` | `portal.pay` | @Requires |
| POST | `/v1/portal/invoices/{id}/charges` | `portal.pay` | @Requires |
| GET | `/v1/portal/invoices/{id}/attempts` | `portal.read` | @Requires |
| GET | `/v1/portal/payment-methods` | `portal.read` | @DecidedInService |
| POST | `/v1/portal/payment-methods` | `portal.pay` | @DecidedInService |
| DELETE | `/v1/portal/payment-methods/{id}` | `portal.pay` | @DecidedInService |
| POST | `/v1/webhooks/payments/{provider}` | none (signed by the payment provider (HMAC over the body), checked by the service; no user token) | @NoPermission |
| GET | `/v1/sandbox/checkout/{id}` | none (the sandbox provider's own test page (development only); the checkout id is the only key, no money moves) | @NoPermission |
| POST | `/v1/sandbox/checkout/{id}/pay` | none (the sandbox provider's own test page (development only); the checkout id is the only key, no money moves) | @NoPermission |
| POST | `/v1/sandbox/checkout/{id}/cancel` | none (the sandbox provider's own test page (development only); nothing is recorded) | @NoPermission |
| GET | `/v1/settings` | `invoice.read` | @Requires |
| PUT | `/v1/settings` | `firm.manage` | @Requires |
| GET | `/v1/workspaces/{id}/slots` | `slots.read` | @Requires |
| GET | `/v1/workspaces/{id}/slots/{season}/facts` | `slots.read` | @DecidedInService |
| PUT | `/v1/workspaces/{id}/slots/{season}` | `slots.manage` | @Requires |
| GET | `/v1/plans` | `account.manage` (in person) | @Requires |
| GET | `/v1/plans/{key}/terms/{version}` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/export` | `account.export` (in person); only the caller's own purchases (owner = token `sub`, in person) | @Requires |
| GET | `/v1/plan-purchases/closing-check` | `account.manage` (in person) | @Requires |
| GET | `/v1/plan-purchases/{id}/confirmation` | `account.manage` (in person) | @Requires |
| POST | `/v1/plan-purchases/{id}/termination` | `account.manage` (in person) | @Requires |
| GET | `/v1/plan-purchases` | `account.manage` (in person) | @Requires |
| POST | `/v1/plan-purchases` | `account.manage` (in person) | @Requires |
| POST | `/v1/plan-purchases/{id}/checkout` | `account.manage` (in person) | @Requires |
| POST | `/v1/plan-purchases/{id}/withdrawal` | `account.manage` (in person) | @Requires |
| POST | `/v1/internal/accounts/{accountId}/plan-purchases/{id}/performance` | none (services only: a client-credentials token with the scope plan-performance:write) | @NoPermission |
| POST | `/v1/internal/accounts/{accountId}/plan-purchases/performance` | none (services only: a client-credentials token with the scope plan-performance:write) | @NoPermission |
| POST | `/v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment` | `plans.refunds` | @Requires |
| GET | `/v1/admin/accounts/{accountId}/plan-purchases` | `plans.refunds` | @Requires |
| GET | `/v1/admin/plan-refunds` | `plans.refunds` | @Requires |
| GET | `/v1/statement-matching/settings` | `invoice.read` | @Requires |
| PUT | `/v1/statement-matching/settings` | `firm.manage` | @Requires |
| GET | `/v1/statement-imports` | `invoice.read` | @Requires |
| POST | `/v1/statement-imports/{documentId}/proposals` | `invoice.issue` | @Requires |
| GET | `/v1/statement-matches` | `invoice.read` | @Requires |
| POST | `/v1/statement-matches/{id}/confirm` | `invoice.issue` | @Requires |
| POST | `/v1/statement-matches/{id}/reject` | `invoice.issue` | @Requires |
| GET | `/v1/extra-work` | `invoice.read` | @Requires |
| POST | `/v1/extra-work` | `invoice.issue` | @Requires |
| GET | `/v1/extra-work/{id}` | `invoice.read` | @Requires |
| DELETE | `/v1/extra-work/{id}` | `invoice.issue` | @Requires |
| PATCH | `/v1/extra-work/{id}` | `invoice.issue` | @Requires |
| POST | `/v1/extra-work/{id}/transitions` | `invoice.credit` | @Requires |
| GET | `/v1/extra-work/{id}/history` | `invoice.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## compliance-service ([compliance.yaml](../openapi/compliance.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/aml-files` | `aml.read` | @Requires |
| POST | `/v1/aml-files` | `aml.write` | @Requires |
| GET | `/v1/aml-files/{id}` | `aml.read` | @Requires |
| DELETE | `/v1/aml-files/{id}` | `aml.write` | @Requires |
| PATCH | `/v1/aml-files/{id}` | `aml.write` | @Requires |
| POST | `/v1/aml-files/{id}/transitions` | `aml.write` | @Requires |
| GET | `/v1/aml-files/{id}/history` | `aml.read` | @Requires |
| GET | `/v1/aml-files/{id}/rounds` | `aml.read` | @Requires |
| PUT | `/v1/aml-files/{id}/retention` | `aml.approve` | @Requires |
| PUT | `/v1/aml-files/{id}/hold` | `aml.approve` | @Requires |
| DELETE | `/v1/aml-files/{id}/hold` | `aml.approve` | @Requires |
| PUT | `/v1/aml-files/{id}/answers` | `aml.write` | @Requires |
| PUT | `/v1/aml-files/{id}/checks/{key}` | `aml.write` | @Requires |
| POST | `/v1/aml-files/{id}/owners` | `aml.write` | @Requires |
| DELETE | `/v1/aml-files/{id}/owners/{ownerId}` | `aml.write` | @Requires |
| PATCH | `/v1/aml-files/{id}/owners/{ownerId}` | `aml.write` | @Requires |
| POST | `/v1/aml-files/{id}/documents` | `aml.write` | @Requires |
| DELETE | `/v1/aml-files/{id}/documents/{documentId}` | `aml.write` | @Requires |
| GET | `/v1/training-log` | `aml.read` | @Requires |
| POST | `/v1/training-log` | `aml.write` | @Requires |
| DELETE | `/v1/training-log/{id}` | `aml.approve` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |

## conversation-service ([conversation.yaml](../openapi/conversation.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/mailboxes` | `mail.read` | @Requires |
| POST | `/v1/mailboxes` | `firm.manage` | @Requires |
| GET | `/v1/mailboxes/{id}` | `mail.read` | @Requires |
| DELETE | `/v1/mailboxes/{id}` | `firm.manage` | @Requires |
| PATCH | `/v1/mailboxes/{id}` | `firm.manage` | @Requires |
| POST | `/v1/mailboxes/{id}/transitions` | `firm.manage` | @Requires |
| GET | `/v1/mailboxes/{id}/history` | `mail.read` | @Requires |
| GET | `/v1/triage-items` | `mail.read` | @Requires |
| GET | `/v1/triage-items/{id}` | `mail.read` | @Requires |
| GET | `/v1/triage-items/{id}/history` | `mail.read` | @Requires |
| POST | `/v1/triage-items/bulk` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/assign` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/wait` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/snooze` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/file` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/priority` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/to-task` | `triage.manage` | @Requires |
| POST | `/v1/triage-items/{id}/done` | `triage.manage` | @Requires |
| GET | `/v1/threads` | `mail.read` | @Requires |
| GET | `/v1/threads/{id}` | `mail.read` | @Requires |
| PATCH | `/v1/threads/{id}` | `triage.manage` | @Requires |
| POST | `/v1/threads/{id}/read` | `mail.read` | @Requires |
| POST | `/v1/threads/{id}/unread` | `mail.read` | @Requires |
| POST | `/v1/threads/{id}/transitions` | `triage.manage` | @Requires |
| GET | `/v1/threads/{id}/history` | `mail.read` | @Requires |
| GET | `/v1/messages` | `mail.read`; decided in service on the thread or client named in the query; a portal contact reads the chat (chat threads and messages only) of their own client with `portal.read` | @DecidedInService |
| POST | `/v1/messages` | `mail.send`; decided in service on the thread or client named in the body; a portal contact writes with `portal.message` on their own client's chat | @DecidedInService |
| GET | `/v1/messages/{id}` | `mail.read` | @Requires |
| POST | `/v1/messages/{id}/transitions` | `mail.read` | @Requires |
| GET | `/v1/mail` | `mail.read` | @Requires |
| POST | `/v1/mail` | `mail.send` | @Requires |
| GET | `/v1/mail/{id}` | `mail.read` | @Requires |
| DELETE | `/v1/mail/{id}` | `mail.send` | @Requires |
| PATCH | `/v1/mail/{id}` | `mail.send` | @Requires |
| POST | `/v1/mail/{id}/transitions` | `mail.send` | @Requires |
| GET | `/v1/mail/{id}/history` | `mail.read` | @Requires |
| POST | `/v1/mail/{id}/send` | `mail.send` | @Requires |
| GET | `/v1/templates` | `firm.read` | @Requires |
| POST | `/v1/templates` | `firm.manage` | @Requires |
| GET | `/v1/templates/{id}` | `firm.read` | @Requires |
| DELETE | `/v1/templates/{id}` | `firm.manage` | @Requires |
| PATCH | `/v1/templates/{id}` | `firm.manage` | @Requires |
| POST | `/v1/templates/{id}/transitions` | `firm.manage` | @Requires |
| GET | `/v1/templates/{id}/history` | `firm.read` | @Requires |
| GET | `/v1/inbox/settings` | `firm.read` | @Requires |
| PUT | `/v1/inbox/settings` | `firm.manage` | @Requires |
| GET | `/v1/mail-settings` | `firm.read` | @Requires |
| PUT | `/v1/mail-settings` | `firm.manage` | @Requires |
| POST | `/v1/mail-settings/verify` | `firm.manage` | @Requires |
| GET | `/v1/comments` | `firm.read`; the record's own read permission (for example `job.read`) is decided in service by asking the owning service; the answer is 404 when it fails | @Requires |
| POST | `/v1/comments` | `comment.write`; the record's own read permission is also decided in service; the answer is 404 when the caller cannot read the record | @Requires |
| DELETE | `/v1/comments/{id}` | `comment.write` | @Requires |
| PATCH | `/v1/comments/{id}` | `comment.write` | @Requires |
| GET | `/v1/feedback/prompt` | `portal.read` | @DecidedInService |
| GET | `/v1/away` | `mail.read`; decided in service on the client named in the query; a portal contact reads it with `portal.read` on their own client | @DecidedInService |
| GET | `/v1/chat/state` | `mail.read`; decided in service on the client named in the query; a portal contact reads their own client's chat with `portal.read` | @DecidedInService |
| POST | `/v1/chat/read` | `mail.read`; decided in service on the client named in the query; a portal contact marks their own client's chat with `portal.read` | @DecidedInService |
| GET | `/v1/hand-back` | `mail.read` | @Requires |
| PUT | `/v1/feedback/{id}` | `portal.message` | @DecidedInService |
| POST | `/v1/inbound/raw` | none (mail relay webhook, signature checked) | @NoPermission |
| POST | `/v1/inbound/delivery-events` | none (provider delivery webhook, signature checked) | @NoPermission |
| POST | `/v1/inbound/{mailboxToken}` | none (provider webhook, per-mailbox token and signature checked) | @NoPermission |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |

## document-service ([document.yaml](../openapi/document.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/documents` | `document.read` | not compared |
| POST | `/v1/documents` | `document.upload` | not compared |
| POST | `/v1/documents/{documentId}/complete` | `document.upload` | not compared |
| GET | `/v1/documents/{documentId}` | `document.read` | not compared |
| DELETE | `/v1/documents/{documentId}` | `document.upload` | not compared |
| GET | `/v1/documents/{documentId}/pages/{page}.png` | `document.read` | not compared |
| GET | `/v1/documents/{documentId}/text` | `document.read` | not compared |
| POST | `/v1/imports/broker-csv` | `document.upload` | not compared |
| GET | `/v1/imports/broker-csv/template` | none (Column names only, no data) | not compared |
| GET | `/v1/files` | `client.read`; Portal contacts: portal.read on the client, files shared with them and their own uploads only. | not compared |
| POST | `/v1/files` | `job.write`; Portal contacts: portal.upload on the client (and entity). | not compared |
| GET | `/v1/files/sort-queue` | `client.read` | not compared |
| GET | `/v1/files/sort-keywords` | `client.read` | not compared |
| POST | `/v1/files/sort-keywords` | `job.write` | not compared |
| DELETE | `/v1/files/sort-keywords/{keywordId}` | `job.write` | not compared |
| POST | `/v1/files/{fileId}/sort` | `job.write` | not compared |
| GET | `/v1/files/{fileId}` | `client.read`; Portal contacts: portal.read on the client, files shared with them and their own uploads only. `?show=special` on a paper with special data also needs `client.special.read` (TX21). | not compared |
| DELETE | `/v1/files/{fileId}` | `job.write` | not compared |
| PATCH | `/v1/files/{fileId}` | `job.write` | not compared |
| POST | `/v1/files/visits` | `client.read` | not compared |
| GET | `/v1/client-exports` | `client.offboard` | not compared |
| POST | `/v1/client-exports` | `client.offboard` | not compared |
| GET | `/v1/client-exports/{exportId}` | `client.offboard` | not compared |
| DELETE | `/v1/client-exports/{exportId}` | `client.offboard` | not compared |
| PUT | `/v1/client-exports/{exportId}/parts/{part}` | `client.offboard` | not compared |
| POST | `/v1/client-exports/{exportId}/build` | `client.offboard` | not compared |
| POST | `/v1/client-exports/{exportId}/link` | `client.offboard` | not compared |
| GET | `/v1/firm-exports` | `client.offboard` | not compared |
| POST | `/v1/firm-exports` | `client.offboard` | not compared |
| GET | `/v1/firm-exports/{exportId}` | `client.offboard` | not compared |
| POST | `/v1/firm-exports/{exportId}/link` | `client.offboard` | not compared |
| GET | `/v1/entity-retention` | `client.offboard` | not compared |
| PUT | `/v1/entity-retention/{entityId}` | `client.offboard` | not compared |
| GET | `/v1/entity-retention/{entityId}/erasures` | `client.offboard` | not compared |
| POST | `/v1/entity-retention/{entityId}/erasures` | `client.offboard` | not compared |
| POST | `/v1/files/{fileId}/restore` | `job.write` | not compared |
| POST | `/v1/files/{fileId}/confidential` | `job.write`; Members only: a portal contact gets 404. | not compared |
| DELETE | `/v1/files/{fileId}/confidential` | `job.write`; Members only: a portal contact gets 404. | not compared |
| GET | `/v1/files/{fileId}/versions` | `client.read`; Members only: a portal contact gets 404. | not compared |
| POST | `/v1/files/{fileId}/versions` | `job.write` | not compared |
| POST | `/v1/files/{fileId}/versions/{number}/complete` | `job.write` | not compared |
| GET | `/v1/files/{fileId}/versions/{number}/content` | `client.read`; Members only: a portal contact gets 404. A paper with special data also needs `client.special.read`, as for the content (TX21). | not compared |
| POST | `/v1/files/{fileId}/complete` | `job.write`; Portal contacts: portal.upload on the client, their own uploads only. | not compared |
| POST | `/v1/files/{fileId}/transitions` | `job.write` | not compared |
| GET | `/v1/files/{fileId}/history` | `client.read`; Portal contacts: portal.read, as for reading the file. | not compared |
| GET | `/v1/files/{fileId}/content` | `client.read`; Portal contacts: portal.read, as for reading the file. A paper with special data also needs `client.special.read` (TX21). | not compared |
| GET | `/v1/files/{fileId}/statement` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| GET | `/v1/files/{fileId}/statement/export` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| GET | `/v1/bookkeeping/files-index` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| POST | `/v1/bookkeeping/saft-readiness` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| GET | `/v1/bookkeeping/account-mapping` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| PUT | `/v1/bookkeeping/account-mapping` | `job.write`; Members only; a portal contact gets 404. | not compared |
| GET | `/v1/bookkeeping/journal-imports` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| POST | `/v1/bookkeeping/journal-imports` | `job.write`; Members only; a portal contact gets 404. | not compared |
| GET | `/v1/bookkeeping/journal-imports/{importId}` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| DELETE | `/v1/bookkeeping/journal-imports/{importId}` | `job.write`; Members only; a portal contact gets 404. | not compared |
| GET | `/v1/bookkeeping/journal-imports/{importId}/lines` | `client.read`; Members only; a portal contact gets 404 even with portal.read. | not compared |
| POST | `/v1/bookkeeping/journal-imports/{importId}/confirm` | `job.write`; Members only; a portal contact gets 404. | not compared |
| POST | `/v1/internal/firm-files` | none (services only: a client-credentials token with the scope files:ingest) | not compared |
| POST | `/v1/internal/firm-files/{fileId}/file` | none (services only: a client-credentials token with the scope files:ingest) | not compared |
| GET | `/health/live` | none (liveness or readiness probe; no data) | not compared |
| GET | `/health/ready` | none (liveness or readiness probe; no data) | not compared |
| GET | `/v1/users/me/export` | `account.export` (in person) | not compared |
| GET | `/v1/record-kinds` | `firm.read` | not compared |
| GET | `/v1/document-types` | none (reference text for everyone signed in; no user or firm data) | not compared |
| GET | `/version` | none (build identity only; no data) | not compared |

## filing-service ([filing.yaml](../openapi/filing.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/cases` | `case.read`; decided case by case; a delegate sees only the granted tax years | @DecidedInService |
| POST | `/v1/cases` | `case.create` + `case.manage` (in person); decided in the service: the taxpayer in person (`case.manage`; a delegated token gets 403 `owner_in_person_required`), or a custodian with a free slot (`case.create`) | @DecidedInService |
| POST | `/v1/cases/firm-client` | `case.manage` (in person); decided in the service: the taxpayer in person on her own account (a delegated token gets 403 `owner_in_person_required`) | @DecidedInService |
| GET | `/v1/cases/{id}` | `case.read` | @Requires |
| DELETE | `/v1/cases/{id}` | `case.manage` (in person); decided in the service: the taxpayer in person | @DecidedInService |
| POST | `/v1/cases/{id}/transitions` | `case.write`; `awaiting_client_approval` also needs `filing.prepare`; `approved` and the send-back `filing.approve` (in person); `abandoned` `case.manage` (in person); `filed` `filing.submit` (in person, PV20); `ready_for_review` and `awaiting_client_approval` read the missing list (`case.read`) | @Requires |
| GET | `/v1/cases/{id}/interview` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/answers` | `case.read` | @Requires |
| PUT | `/v1/cases/{id}/answers/{key}` | `case.write` | @Requires |
| GET | `/v1/cases/{id}/documents/required` | `document.read`; decided in the service: a person on the case, or a service token with the scope documents:required on a firm's client's case | @DecidedInService |
| GET | `/v1/cases/{id}/documents` | `document.read` | @Requires |
| GET | `/v1/cases/{id}/proposals/{documentId}` | `document.read` | @Requires |
| POST | `/v1/cases/{id}/proposals/{documentId}/confirm` | `case.write` + `document.upload` | @Requires |
| POST | `/v1/cases/{id}/proposals/confirm-many` | `case.write` + `document.upload` | @Requires |
| GET | `/v1/cases/{id}/documents/fields/{docType}` | `document.read` | @Requires |
| GET | `/v1/cases/{id}/documents/{documentId}/values` | `document.read` | @Requires |
| DELETE | `/v1/cases/{id}/documents/{documentId}` | `case.write` + `document.upload` | @Requires |
| POST | `/v1/cases/{id}/documents/{documentId}/manual` | `case.write` + `document.upload` | @Requires |
| PUT | `/v1/cases/{id}/documents/{documentId}/placement` | `case.write` + `document.upload` | @Requires |
| GET | `/v1/cases/{id}/document-requests` | `case.read` | @Requires |
| POST | `/v1/cases/{id}/document-requests` | `filing.prepare`; delegates only: the owner gets 403 `delegate_required`; a locked case is 403 `case_locked` | @Requires |
| POST | `/v1/cases/{id}/document-requests/{requestId}/items/{itemId}/dismiss` | `document.upload` | @Requires |
| POST | `/v1/cases/{id}/document-requests/{requestId}/cancel` | `filing.prepare` | @Requires |
| GET | `/v1/cases/{id}/details` | `case.read`; `?reveal=egn` also needs `case.personal.reveal` (in person) | @Requires |
| PUT | `/v1/cases/{id}/details` | `case.write` | @Requires |
| GET | `/v1/cases/{id}/details/children` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/computation` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/progress` | `case.read` | @Requires |
| POST | `/v1/cases/{id}/submit` | `case.manage` (in person) | @Requires |
| GET | `/v1/cases/{id}/summary` | `case.read` | @Requires |
| POST | `/v1/cases/{id}/paid-note` | `case.manage` (in person) | @Requires |
| GET | `/v1/cases/{id}/missing` | `case.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/v1/cases/{id}/history` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/versions/{from}/compare/{to}` | `case.read` | @Requires |
| POST | `/v1/cases/{id}/restore` | `case.write` | @Requires |
| POST | `/v1/cases/{id}/corrections` | `filing.prepare`; decided without the data lock of the filed case; a delegate needs `filing:prepare` for the year | @Requires |
| GET | `/v1/cases/{id}/correction` | `case.read` | @Requires |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| GET | `/v1/approval-link/case` | `case.read`; decided in the service on the approval token: the taxpayer of the bound case, through the link | @DecidedInService |
| POST | `/v1/approval-link/decision` | `filing.approve` (in person); decided in the service on the approval token: the taxpayer of the bound case, through the link | @DecidedInService |

## identity-service ([identity.yaml](../openapi/identity.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| POST | `/v1/users` | none (anonymous: registration creates an account and reads no stored data) | @NoPermission |
| POST | `/v1/users/verify` | none (anonymous: the e-mail link token is the proof) | @NoPermission |
| POST | `/v1/password-reset/requests` | none (anonymous: always answers the same, whether the e-mail exists or not) | @NoPermission |
| POST | `/v1/password-reset/confirm` | none (anonymous: the reset link token is the proof) | @NoPermission |
| GET | `/v1/users/me` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me` | `account.delete` (in person) | @Requires |
| POST | `/v1/users/me/reauthentication` | `account.delete` (in person) | @Requires |
| POST | `/v1/users/me/reauthentication/password` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/password` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/email-change` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/email-change/confirm` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/phone` | `account.manage` (in person) | @Requires |
| PUT | `/v1/users/me/phone` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me/phone` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/phone/code` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/phone/confirm` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/v1/users/me/consents` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/consents` | `account.manage` (in person) | @Requires |
| GET | `/v1/legal` | none (public: lists the legal documents in force and their versions; no account data) | @NoPermission |
| GET | `/v1/legal/{document}` | none (public: the text of a legal document in force, the same for everyone; no account data) | @NoPermission |
| GET | `/v1/users/me/mfa` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/enrol` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/activate` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/recovery-codes` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/sessions` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me/sessions/{sessionId}` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/sessions/sign-out-everywhere` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/sessions/sign-out-others` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/sign-in-methods` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/sign-in-methods/google` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me/sign-in-methods/google` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/accountant-profile` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/accountant-profile` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/accountant-profile/acceptances` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/accountant-profile/acceptances` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/tier` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/tier/upgrade` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/tier/downgrade` | `account.manage` (in person) | @Requires |
| GET | `/v1/admin/users` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/lock` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/unlock` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/resend-verification` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/sign-out-everywhere` | `admin.users.read` | @Requires |
| GET | `/v1/admin/break-glass` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass` | `breakglass.request` | @Requires |
| GET | `/v1/admin/break-glass/mine` | `breakglass.request` | @Requires |
| POST | `/v1/admin/break-glass/{id}/end` | `breakglass.request` | @Requires |
| POST | `/v1/admin/break-glass/{id}/approve` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass/{id}/reject` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass/{id}/token` | `breakglass.request` | @Requires |
| PUT | `/v1/admin/users/{id}/roles` | `admin.users.roles` | @Requires |
| GET | `/v1/admin/firm-erasures` | `admin.users.read` | @Requires |
| GET | `/v1/admin/firm-erasures/{id}` | `admin.users.read` | @Requires |
| GET | `/v1/admin/accountants` | `admin.users.read` | @Requires |
| POST | `/v1/admin/accountants/{userId}/approve` | `admin.users.roles` | @Requires |
| POST | `/v1/admin/accountants/{userId}/reject` | `admin.users.roles` | @Requires |
| POST | `/v1/admin/accountants/{userId}/suspend` | `admin.users.roles` | @Requires |
| GET | `/v1/admin/users/{id}/sessions` | `admin.users.read` | @Requires |
| GET | `/v1/internal/accounts/{id}/contact-points` | none (services only: a client-credentials token with the scope contact-points:read, checked in ContactPointService) | @NoPermission |
| GET | `/v1/internal/self-signups/{signupId}` | none (services only: a client-credentials token with the scope signups:read, checked in SelfSignupReadService) | @NoPermission |
| GET | `/v1/users/{id}/erasure` | `admin.users.read` | @Requires |
| GET | `/v1/delegations` | `grant.read.own` | @Requires |
| DELETE | `/v1/delegations/{id}` | `grant.revoke`; decided in the service per record (the accountant holding the grant may end it too) | @DecidedInService |
| POST | `/v1/delegations/invitations` | `grant.create` (in person) | @Requires |
| DELETE | `/v1/delegations/invitations/{id}` | `grant.create` (in person) | @Requires |
| POST | `/v1/delegations/firm` | `grant.create` (in person) | @Requires |
| POST | `/v1/delegations/invitations/accept` | `grant.accept` (in person) | @Requires |
| POST | `/v1/authz/check` | none (asks about the caller's own token; reads no stored record and answers only allow or deny) | @NoPermission |
| POST | `/v1/firms` | `firm.create` (in person) | @Requires |
| GET | `/v1/firms/current` | `firm.read` | @Requires |
| PATCH | `/v1/firms/current` | `firm.manage` | @Requires |
| GET | `/v1/firms/current/erasure-requests` | `firm.manage` | @Requires |
| POST | `/v1/firms/current/erasure-requests` | `firm.manage` | @Requires |
| POST | `/v1/firms/current/erasure-requests/{id}/confirmation` | `firm.manage` | @Requires |
| POST | `/v1/firms/current/erasure-requests/{id}/cancellation` | `firm.manage` | @Requires |
| GET | `/v1/firms/current/acceptances` | `firm.read` | @Requires |
| POST | `/v1/firms/current/acceptances` | `firm.manage` | @Requires |
| GET | `/v1/users/me/firms` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/active-firm` | `account.manage` (in person) | @Requires |
| GET | `/v1/workspaces` | `account.manage` (in person) | @Requires |
| GET | `/v1/workspaces/{id}` | `account.manage` (in person) | @Requires |
| GET | `/v1/workspaces/{id}/clients` | `workspace.read`; decided in the service: a member of the solo workspace (`owner`, `preparer`; `viewer` reads only), the accountant tier | @DecidedInService |
| POST | `/v1/workspaces/{id}/clients` | `client.create`; decided in the service: a member of the solo workspace (`owner`, `preparer`; `viewer` reads only), the accountant tier | @DecidedInService |
| POST | `/v1/workspaces/{id}/clients/{taxpayerId}/archive` | `client.archive`; decided in the service: a member of the solo workspace (`owner`, `preparer`; `viewer` reads only), the accountant tier | @DecidedInService |
| POST | `/v1/workspaces/{id}/clients/{taxpayerId}/unarchive` | `client.archive`; decided in the service: a member of the solo workspace (`owner`, `preparer`; `viewer` reads only), the accountant tier | @DecidedInService |
| POST | `/v1/workspaces/{id}/clients/{taxpayerId}/invite` | `client.invite`; decided in the service: a member of the solo workspace (`owner`, `preparer`; `viewer` reads only), the accountant tier | @DecidedInService |
| POST | `/v1/client-claims/accept` | none (anonymous: the single-use code mailed to the contact address is the proof; it reads nothing else) | @NoPermission |
| GET | `/v1/workspaces/{id}/clients/{taxpayerId}/approval-links` | `workspace.read`; decided in the service: a member of the solo workspace, the accountant tier | @DecidedInService |
| POST | `/v1/workspaces/{id}/clients/{taxpayerId}/approval-links` | `client.invite`; decided in the service: a member of the solo workspace (`owner`, `preparer`), the accountant tier | @DecidedInService |
| POST | `/v1/approval-links/open` | none (anonymous: the link token mailed to the managed client is the proof; it reads only the link state) | @NoPermission |
| POST | `/v1/approval-links/code` | none (anonymous: the link token is the proof; the code goes only to the client's own address) | @NoPermission |
| POST | `/v1/approval-links/verify` | none (anonymous: the link token and the code mailed to the client's address are the two proofs) | @NoPermission |
| GET | `/v1/taxpayers/me` | `account.manage` (in person) | @Requires |
| GET | `/v1/members` | `firm.read` | @Requires |
| GET | `/v1/members/{id}` | `firm.read` | @Requires |
| PATCH | `/v1/members/{id}` | `firm.members.manage` | @Requires |
| POST | `/v1/members/{id}/transitions` | `firm.members.manage` | @Requires |
| GET | `/v1/invites` | `firm.members.manage` | @Requires |
| POST | `/v1/invites` | `firm.members.manage` | @Requires |
| DELETE | `/v1/invites/{id}` | `firm.members.manage` | @Requires |
| POST | `/v1/invites/accept` | `firm.join` (in person) | @Requires |
| POST | `/v1/contact-invites` | `client.write` | @Requires |
| POST | `/v1/contact-invites/accept` | `firm.join` (in person) | @Requires |
| POST | `/v1/firm-self-joins` | `firm.join` (in person) | @Requires |
| GET | `/v1/absences` | `firm.read` | @Requires |
| POST | `/v1/absences` | `firm.read`; decided in the service: one's own absence, or anyone's with `firm.members.manage` (else 403 `permission_missing`) | @Requires |
| DELETE | `/v1/absences/{id}` | `firm.read`; decided in the service: one's own absence, or anyone's with `firm.members.manage` (else 403 `permission_missing`) | @Requires |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |
| GET | `/login` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login` | none (sign-in form post handled by Spring Security; no token yet) | framework (no controller) |
| GET | `/login/otp` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/login/otp/enrol` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp/enrol` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp/done` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/oauth2/authorization/google` | none (sign-in page or step for the browser before any token; no stored data) | framework (no controller) |
| GET | `/login/oauth2/code/google` | none (sign-in page or step for the browser before any token; no stored data) | framework (no controller) |
| GET | `/login/google/terms` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/google/terms` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/google/terms/cancel` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/login/google/link` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/google/link` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/login/google/confirm` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/google/confirm` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/logout` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/.well-known/openid-configuration` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| GET | `/oauth2/authorize` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| POST | `/oauth2/token` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| GET | `/oauth2/jwks` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| POST | `/oauth2/revoke` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| POST | `/oauth2/introspect` | none (OAuth 2.0 / OpenID Connect protocol endpoint served by Spring Authorization Server) | framework (no controller) |
| GET | `/userinfo` | none (OpenID Connect: the claims of the presented token itself) | framework (no controller) |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## insights-service ([insights.yaml](../openapi/insights.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/today/{memberId}` | `job.read` | @Requires |
| GET | `/v1/reports/{name}` | `report.read` | @Requires |
| GET | `/v1/reports/{name}/export` | `report.read` | @Requires |
| GET | `/v1/planner` | `report.read` | @Requires |
| GET | `/v1/search` | `client.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## notification-service ([notification.yaml](../openapi/notification.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/notifications/preferences` | `account.manage` (in person) | @Requires |
| PUT | `/v1/notifications/preferences` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/preferences/texts` | `account.manage` (in person) | @Requires |
| PUT | `/v1/notifications/preferences/texts` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/controls` | `account.manage` (in person) | @Requires |
| PUT | `/v1/notifications/controls/urgent-only` | `account.manage` (in person) | @Requires |
| PUT | `/v1/notifications/controls/mutes` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/notifications/controls/mutes/{kind}/{sourceId}` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/firm-defaults` | `firm.read` | @Requires |
| PUT | `/v1/notifications/firm-defaults` | `firm.manage` | @Requires |
| GET | `/v1/notifications/text-costs` | `firm.manage` | @Requires |
| GET | `/v1/notifications/devices` | `account.manage` (in person) | @Requires |
| POST | `/v1/notifications/devices` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/notifications/devices/{id}` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/sent` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/catalogue` | `account.manage` (in person) | @Requires |
| GET | `/v1/notifications/inbox` | `account.manage` (in person) | @Requires |
| POST | `/v1/notifications/inbox/{id}/read` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/v1/email-preferences` | `account.manage` (in person) | @Requires |
| PUT | `/v1/email-preferences` | `account.manage` (in person) | @Requires |
| GET | `/v1/email/unsubscribe/{token}` | none (unsubscribe link, the signed token names the account and category) | @NoPermission |
| POST | `/v1/email/unsubscribe/{token}` | none (unsubscribe link, the signed token names the account and category) | @NoPermission |
| POST | `/v1/webhooks/email-events` | none (provider webhook, signature over the exact body checked) | @NoPermission |
| POST | `/v1/webhooks/text-events` | none (provider webhook, signature over the exact body checked) | @NoPermission |
| GET | `/v1/admin/templates` | `admin.templates.read` | @Requires |
| GET | `/v1/admin/templates/{name}/{locale}` | `admin.templates.read` | @Requires |
| POST | `/v1/admin/templates/{name}/{locale}/test-send` | `admin.templates.send` | @Requires |
| GET | `/dev/templates` | none (development preview of template text; dev and local profiles only) | @NoPermission |
| GET | `/dev/templates/{name}/{locale}` | none (development preview of template text; dev and local profiles only) | @NoPermission |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## practice-service ([practice.yaml](../openapi/practice.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/clients` | `client.read`; restricted clients are hidden (404) unless the caller also holds `client.restricted.read` | @Requires |
| POST | `/v1/clients` | `client.write` | @Requires |
| GET | `/v1/clients/{id}` | `client.read`; restricted clients are hidden (404) unless the caller also holds `client.restricted.read` | @Requires |
| PATCH | `/v1/clients/{id}` | `client.write` | @Requires |
| POST | `/v1/clients/{id}/transitions` | `client.offboard` | @Requires |
| GET | `/v1/clients/{id}/history` | `client.read`; restricted clients are hidden (404) unless the caller also holds `client.restricted.read` | @Requires |
| GET | `/v1/clients/{id}/service-suggestions` | `client.read` | @Requires |
| POST | `/v1/clients/bulk` | `client.assign` | @Requires |
| GET | `/v1/entities` | `client.read` | @Requires |
| POST | `/v1/entities` | `client.write` | @Requires |
| GET | `/v1/entities/{id}` | `client.read` | @Requires |
| DELETE | `/v1/entities/{id}` | `client.write` | @Requires |
| PATCH | `/v1/entities/{id}` | `client.write` | @Requires |
| POST | `/v1/entities/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/entities/{id}/filing-authority` | `client.read` | @Requires |
| GET | `/v1/entities/{id}/history` | `client.read` | @Requires |
| POST | `/v1/internal/contact-matches` | none (services only: a client-credentials token with the scope contacts:match) | @NoPermission |
| GET | `/v1/internal/entities/{id}/filing-authority` | none (services only: a client-credentials token with the scope filers:read) | @NoPermission |
| GET | `/v1/contacts` | `client.read` | @Requires |
| POST | `/v1/contacts` | `client.write` | @Requires |
| GET | `/v1/contacts/{id}` | `client.read` | @Requires |
| DELETE | `/v1/contacts/{id}` | `client.write` | @Requires |
| PATCH | `/v1/contacts/{id}` | `client.write` | @Requires |
| POST | `/v1/contacts/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/contacts/{id}/history` | `client.read` | @Requires |
| GET | `/v1/facts` | `client.read` | @Requires |
| POST | `/v1/facts` | `client.write` | @Requires |
| GET | `/v1/facts/{id}` | `client.read` | @Requires |
| DELETE | `/v1/facts/{id}` | `client.write` | @Requires |
| PATCH | `/v1/facts/{id}` | `client.write` | @Requires |
| POST | `/v1/facts/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/facts/{id}/history` | `client.read` | @Requires |
| GET | `/v1/assignments` | `client.read` | @Requires |
| POST | `/v1/assignments` | `client.assign` | @Requires |
| GET | `/v1/assignments/{id}` | `client.read` | @Requires |
| DELETE | `/v1/assignments/{id}` | `client.assign` | @Requires |
| PATCH | `/v1/assignments/{id}` | `client.assign` | @Requires |
| POST | `/v1/assignments/{id}/transitions` | `client.assign` | @Requires |
| GET | `/v1/assignments/{id}/history` | `client.read` | @Requires |
| GET | `/v1/services` | `client.read` | @Requires |
| POST | `/v1/services` | `firm.manage` | @Requires |
| POST | `/v1/services/seed` | `firm.manage` | @Requires |
| GET | `/v1/service-catalogue` | `client.read` | @Requires |
| GET | `/v1/service-catalogue/{key}` | `client.read` | @Requires |
| GET | `/v1/services/{id}` | `client.read` | @Requires |
| DELETE | `/v1/services/{id}` | `firm.manage` | @Requires |
| PATCH | `/v1/services/{id}` | `firm.manage` | @Requires |
| POST | `/v1/services/{id}/transitions` | `firm.manage` | @Requires |
| GET | `/v1/services/{id}/history` | `client.read` | @Requires |
| GET | `/v1/engagements` | `client.read` | @Requires |
| POST | `/v1/engagements` | `client.write` | @Requires |
| GET | `/v1/engagements/{id}` | `client.read` | @Requires |
| DELETE | `/v1/engagements/{id}` | `client.write` | @Requires |
| PATCH | `/v1/engagements/{id}` | `client.write` | @Requires |
| POST | `/v1/engagements/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/engagements/{id}/history` | `client.read` | @Requires |
| GET | `/v1/proposals` | `client.read` | @Requires |
| POST | `/v1/proposals` | `proposal.write` | @Requires |
| GET | `/v1/proposals/{id}` | `client.read` | @Requires |
| DELETE | `/v1/proposals/{id}` | `proposal.write` | @Requires |
| PATCH | `/v1/proposals/{id}` | `proposal.write` | @Requires |
| POST | `/v1/proposals/{id}/transitions` | `proposal.write` | @Requires |
| GET | `/v1/proposals/{id}/history` | `client.read` | @Requires |
| POST | `/v1/proposals/{id}/send` | `proposal.write` | @Requires |
| POST | `/v1/proposals/{id}/fee-change` | `proposal.write` | @Requires |
| GET | `/v1/proposals/{id}/fee-letter` | `client.read` | @Requires |
| GET | `/v1/portal/proposals/{id}/fee-letter` | `portal.read` | @Requires |
| GET | `/v1/portal/clients/{id}/entities` | `portal.read` | @Requires |
| GET | `/v1/portal/clients/{id}/fee-letters` | `portal.read` | @Requires |
| GET | `/v1/portal/clients/{id}/proposals` | `portal.read` | @Requires |
| GET | `/v1/portal/proposals/{id}` | `portal.read` | @Requires |
| POST | `/v1/portal/proposals/{id}/accept` | `portal.sign` | @Requires |
| GET | `/v1/portal/proposals/{id}/contract` | `portal.read` | @Requires |
| POST | `/v1/portal/proposals/{id}/withdrawal` | `portal.sign` | @Requires |
| GET | `/v1/proposals/{id}/consumer-contract` | `client.read` | @Requires |
| POST | `/v1/proposals/{id}/consumer-contract/settlement` | `proposal.write` | @Requires |
| POST | `/v1/portal/proposals/{id}/decline` | `portal.sign` | @Requires |
| GET | `/v1/portal/news-consent` | `portal.read`; decided in the service (the client group is a query parameter) | @DecidedInService |
| PUT | `/v1/portal/news-consent` | `portal.read`; decided in the service (the client group is a query parameter); the consent is her own | @DecidedInService |
| GET | `/v1/portal/poas` | `portal.read`; decided in the service (the client group is a query parameter) | @DecidedInService |
| POST | `/v1/portal/poas/{id}/approve` | `portal.sign` | @Requires |
| GET | `/v1/portal/poas/{id}/copy` | `portal.read` | @Requires |
| POST | `/v1/portal/poas/{id}/withdraw` | `portal.sign` | @Requires |
| GET | `/v1/poas/{id}/text` | `client.read` | @Requires |
| POST | `/v1/proposals/{id}/sign-callback` | none (provider callback, signature checked) | @NoPermission |
| GET | `/v1/poas` | `client.read` | @Requires |
| POST | `/v1/poas` | `poa.write` | @Requires |
| GET | `/v1/poas/{id}` | `client.read` | @Requires |
| DELETE | `/v1/poas/{id}` | `poa.write` | @Requires |
| PATCH | `/v1/poas/{id}` | `poa.write` | @Requires |
| POST | `/v1/poas/{id}/transitions` | `poa.write` | @Requires |
| GET | `/v1/poas/{id}/history` | `client.read` | @Requires |
| GET | `/v1/keps` | `client.read` | @Requires |
| POST | `/v1/keps` | `poa.write` | @Requires |
| GET | `/v1/keps/{id}` | `client.read` | @Requires |
| DELETE | `/v1/keps/{id}` | `poa.write` | @Requires |
| PATCH | `/v1/keps/{id}` | `poa.write` | @Requires |
| POST | `/v1/keps/{id}/transitions` | `poa.write` | @Requires |
| GET | `/v1/keps/{id}/history` | `client.read` | @Requires |
| GET | `/v1/intake-forms` | `client.read` | @Requires |
| POST | `/v1/intake-forms` | `client.write` | @Requires |
| GET | `/v1/intake-forms/{id}` | `client.read` | @Requires |
| DELETE | `/v1/intake-forms/{id}` | `client.write` | @Requires |
| PATCH | `/v1/intake-forms/{id}` | `client.write` | @Requires |
| POST | `/v1/intake-forms/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/intake-forms/{id}/history` | `client.read` | @Requires |
| GET | `/v1/portal-access` | `client.read` | @Requires |
| POST | `/v1/portal-access` | `client.write` | @Requires |
| GET | `/v1/portal-access/{id}` | `client.read` | @Requires |
| DELETE | `/v1/portal-access/{id}` | `client.write` | @Requires |
| PATCH | `/v1/portal-access/{id}` | `client.write` | @Requires |
| POST | `/v1/portal-access/{id}/transitions` | `client.write` | @Requires |
| POST | `/v1/portal-access/{id}/invite` | `client.write` | @Requires |
| GET | `/v1/portal-access/{id}/history` | `client.read` | @Requires |
| GET | `/v1/leads` | `client.read` | @Requires |
| POST | `/v1/leads` | `client.write` | @Requires |
| GET | `/v1/leads/{id}` | `client.read` | @Requires |
| DELETE | `/v1/leads/{id}` | `client.write` | @Requires |
| PATCH | `/v1/leads/{id}` | `client.write` | @Requires |
| POST | `/v1/leads/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/leads/{id}/history` | `client.read` | @Requires |
| GET | `/v1/related-people` | `client.read` | @Requires |
| POST | `/v1/related-people` | `client.write` | @Requires |
| GET | `/v1/related-people/{id}` | `client.read` | @Requires |
| DELETE | `/v1/related-people/{id}` | `client.write` | @Requires |
| PATCH | `/v1/related-people/{id}` | `client.write` | @Requires |
| POST | `/v1/related-people/{id}/transitions` | `client.write` | @Requires |
| GET | `/v1/related-people/{id}/history` | `client.read` | @Requires |
| GET | `/v1/firm-legal-details` | `firm.read` | @Requires |
| PUT | `/v1/firm-legal-details` | `firm.manage` | @Requires |
| GET | `/v1/firm-branding` | `firm.read` | @Requires |
| PUT | `/v1/firm-branding` | `firm.manage` | @Requires |
| PUT | `/v1/firm-branding/logo` | `firm.manage` | @Requires |
| DELETE | `/v1/firm-branding/logo` | `firm.manage` | @Requires |
| GET | `/v1/public/branding/{firmId}` | none (a firm's public face (name, colour, logo) for its portal and invitation landing; no client data) | @NoPermission |
| GET | `/v1/public-page` | `firm.read` | @Requires |
| PUT | `/v1/public-page` | `firm.manage` | @Requires |
| GET | `/v1/public/firms/by-id/{firmId}` | none (the address (slug) of a firm's open public page, for identity's join link by firm id; nothing else) | @NoPermission |
| GET | `/v1/public/firms/{slug}` | none (a firm's open public page (its texts, live services and default fees, branding); no client data) | @NoPermission |
| POST | `/v1/clients/{id}/individual-proposal` | `proposal.write` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |

## submission-service ([submission.yaml](../openapi/submission.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/preparations` | `filing.prepare`; decided in the service on the case filing-service returns | @DecidedInService |
| POST | `/v1/preparations` | `filing.prepare`; decided in the service on the case filing-service returns | @DecidedInService |
| GET | `/v1/preparations/{id}` | `filing.prepare`; decided in the service on the stored taxpayer and tax year | @DecidedInService |
| GET | `/v1/preparations/{id}/form.pdf` | `filing.prepare`; decided in the service on the stored taxpayer and tax year | @DecidedInService |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## tax-engine ([tax-engine.yaml](../openapi/tax-engine.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| POST | `/v1/{country}/{year}/interview/next` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/interview/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/questions` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/documents/required` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/documents/fields/{docType}` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/deadlines` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/deadlines/events/{ruleKey}` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/obligation-questions` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/obligations` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/vat/layout` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/vat/returns/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/vat/returns/files` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/vat/files/read` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/vat/postings/propose` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/payroll/layout` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/payroll/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/payroll/civil-contracts/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/payroll/declarations` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/corporate/layout` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/corporate/return/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/corporate/advances/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/corporate/withholding/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/corporate/size/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/advance-tax/layout` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/advance-tax/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/payment` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/missing` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/pack` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/ui` | none (rule pack data (texts); no user data) | @NoPermission |
| GET | `/v1/{country}/{year}/details` | none (rule pack data (field descriptions); no user data) | @NoPermission |
| POST | `/v1/{country}/{year}/carryover` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/interview/next` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/interview/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{year}/questions` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{year}/documents/required` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{year}/documents/fields/{docType}` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/{year}/deadlines` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{year}/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/missing` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/estimate` | none (anonymous: public estimate without an account; no case, no principal, no storage) | @NoPermission |
| GET | `/v1/jurisdictions` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| GET | `/v1/admin/packs` | `admin.rulepacks.publish` | @Requires |
| POST | `/v1/admin/packs/releases` | `admin.rulepacks.publish` | @Requires |
| POST | `/v1/admin/packs/uploads` | `admin.rulepacks.publish` | @Requires |
| POST | `/v1/admin/packs/{packId}/status` | `admin.rulepacks.publish` | @Requires |
| POST | `/v1/admin/packs/changes/{changeId}/approve` | `admin.rulepacks.publish` | @Requires |
| POST | `/v1/admin/packs/changes/{changeId}/reject` | `admin.rulepacks.publish` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## work-service ([work.yaml](../openapi/work.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/jobs` | `job.read` | @Requires |
| POST | `/v1/jobs` | `job.write` | @Requires |
| GET | `/v1/jobs/{id}` | `job.read` | @Requires |
| DELETE | `/v1/jobs/{id}` | `job.write` | @Requires |
| PATCH | `/v1/jobs/{id}` | `job.write` | @Requires |
| POST | `/v1/jobs/{id}/document-request` | `job.write` | @Requires |
| GET | `/v1/jobs/{id}/history` | `job.read` | @Requires |
| POST | `/v1/jobs/bulk` | `job.write` | @Requires |
| GET | `/v1/tasks` | `job.read` | @Requires |
| POST | `/v1/tasks` | `job.write` | @Requires |
| GET | `/v1/tasks/{id}` | `job.read` | @Requires |
| DELETE | `/v1/tasks/{id}` | `job.write` | @Requires |
| PATCH | `/v1/tasks/{id}` | `job.write` | @Requires |
| POST | `/v1/tasks/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/tasks/{id}/history` | `job.read` | @Requires |
| POST | `/v1/tasks/bulk` | `job.write` | @Requires |
| GET | `/v1/deadlines` | `job.read` | @Requires |
| POST | `/v1/deadlines` | `job.write` | @Requires |
| GET | `/v1/deadlines/{id}` | `job.read` | @Requires |
| DELETE | `/v1/deadlines/{id}` | `job.write` | @Requires |
| PATCH | `/v1/deadlines/{id}` | `job.write` | @Requires |
| POST | `/v1/deadlines/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/deadlines/{id}/history` | `job.read` | @Requires |
| POST | `/v1/deadlines/generate` | `firm.manage` | @Requires |
| PUT | `/v1/deadlines/decisions` | `firm.manage` | @Requires |
| GET | `/v1/requests` | `job.read` | @Requires |
| POST | `/v1/requests` | `job.write` | @Requires |
| GET | `/v1/requests/{id}` | `job.read` | @Requires |
| DELETE | `/v1/requests/{id}` | `job.write` | @Requires |
| PATCH | `/v1/requests/{id}` | `job.write` | @Requires |
| POST | `/v1/requests/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/requests/{id}/history` | `job.read` | @Requires |
| POST | `/v1/requests/{id}/items/{itemId}/received` | `job.write` | @Requires |
| POST | `/v1/requests/{id}/items/{itemId}/accept` | `job.write` | @Requires |
| POST | `/v1/requests/{id}/items/{itemId}/reject` | `job.write` | @Requires |
| POST | `/v1/requests/{id}/items/{itemId}/reopen` | `job.write` | @Requires |
| POST | `/v1/requests/{id}/remind` | `job.write` | @Requires |
| GET | `/v1/portal/requests` | `portal.upload` | @DecidedInService |
| POST | `/v1/portal/requests/{id}/items/{itemId}/dont-have` | `portal.upload` | @Requires |
| POST | `/v1/portal/requests/{id}/items/{itemId}/later` | `portal.upload` | @Requires |
| POST | `/v1/portal/requests/{id}/items/{itemId}/reopen` | `portal.upload` | @Requires |
| GET | `/v1/portal/returns` | `portal.read` | @DecidedInService |
| GET | `/v1/meetings` | `job.read` | @Requires |
| POST | `/v1/meetings` | `meeting.write` | @Requires |
| GET | `/v1/meetings/{id}` | `job.read` | @Requires |
| DELETE | `/v1/meetings/{id}` | `meeting.write` | @Requires |
| PATCH | `/v1/meetings/{id}` | `meeting.write` | @Requires |
| POST | `/v1/meetings/{id}/transitions` | `meeting.write` | @Requires |
| GET | `/v1/meetings/{id}/history` | `job.read` | @Requires |
| GET | `/v1/slots` | `job.read` | @Requires |
| POST | `/v1/slots` | `meeting.write` | @Requires |
| GET | `/v1/slots/{id}` | `job.read` | @Requires |
| DELETE | `/v1/slots/{id}` | `meeting.write` | @Requires |
| GET | `/v1/nra-letters` | `job.read` | @Requires |
| POST | `/v1/nra-letters` | `job.write` | @Requires |
| GET | `/v1/nra-letters/{id}` | `job.read` | @Requires |
| PATCH | `/v1/nra-letters/{id}` | `job.write` | @Requires |
| POST | `/v1/nra-letters/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/nra-letters/{id}/history` | `job.read` | @Requires |
| GET | `/v1/registrations` | `job.read` | @Requires |
| POST | `/v1/registrations` | `job.write` | @Requires |
| GET | `/v1/registrations/{id}` | `job.read` | @Requires |
| DELETE | `/v1/registrations/{id}` | `job.write` | @Requires |
| PATCH | `/v1/registrations/{id}` | `job.write` | @Requires |
| POST | `/v1/registrations/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/registrations/{id}/history` | `job.read` | @Requires |
| POST | `/v1/registrations/{id}/follow-ups` | `job.write` | @Requires |
| GET | `/v1/registration-types` | `job.read` | @Requires |
| GET | `/v1/approvals` | `job.read` | @Requires |
| POST | `/v1/approvals` | `job.write` | @Requires |
| GET | `/v1/approvals/{id}` | `job.read` | @Requires |
| DELETE | `/v1/approvals/{id}` | `job.write` | @Requires |
| PATCH | `/v1/approvals/{id}` | `job.write` | @Requires |
| POST | `/v1/approvals/{id}/transitions` | `job.write` | @Requires |
| GET | `/v1/approvals/{id}/history` | `job.read` | @Requires |
| POST | `/v1/approvals/{id}/answer` | `portal.approve` | @Requires |
| GET | `/v1/time-entries` | `job.read` | @Requires |
| POST | `/v1/time-entries` | `time.submit` | @Requires |
| GET | `/v1/time-entries/{id}` | `job.read` | @Requires |
| DELETE | `/v1/time-entries/{id}` | `time.submit` | @Requires |
| PATCH | `/v1/time-entries/{id}` | `time.submit` | @Requires |
| GET | `/v1/timesheets` | `time.approve` | @Requires |
| GET | `/v1/timesheets/{memberId}/{week}` | `time.submit`; another member's week also needs time.approve | @Requires |
| POST | `/v1/timesheets/{memberId}/{week}/submit` | `time.submit` | @Requires |
| POST | `/v1/timesheets/{memberId}/{week}/approve` | `time.approve` | @Requires |
| POST | `/v1/timesheets/{memberId}/{week}/sendback` | `time.approve` | @Requires |
| GET | `/v1/timesheets/{memberId}/{week}/history` | `time.submit` | @Requires |
| GET | `/v1/checklists/{jobId}` | `job.read` | @Requires |
| PUT | `/v1/checklists/{jobId}` | `job.write` | @Requires |
| GET | `/v1/capacity` | `report.read` | @Requires |
| GET | `/v1/capacity/settings` | `report.read` | @Requires |
| PUT | `/v1/capacity/settings/default` | `firm.manage` | @Requires |
| PUT | `/v1/capacity/settings/members/{memberId}` | `firm.manage` | @Requires |
| GET | `/v1/planner/week` | `report.read` | @Requires |
| GET | `/v1/record-kinds` | `firm.read` | @Requires |
| POST | `/v1/planner/moves` | `firm.manage` | @Requires |
| GET | `/v1/timer` | `time.submit` | @Requires |
| DELETE | `/v1/timer` | `time.submit` | @Requires |
| POST | `/v1/timer/start` | `time.submit` | @Requires |
| POST | `/v1/timer/pause` | `time.submit` | @Requires |
| POST | `/v1/timer/resume` | `time.submit` | @Requires |
| POST | `/v1/timer/stop` | `time.submit` | @Requires |
| GET | `/v1/time-settings` | `job.read` | @Requires |
| PUT | `/v1/time-settings/rounding` | `firm.manage` | @Requires |
| PUT | `/v1/time-settings/members/{memberId}` | `firm.manage` | @Requires |
| PUT | `/v1/time-settings/services/{serviceKey}` | `firm.manage` | @Requires |
| GET | `/v1/time-values` | `report.read` | @Requires |
| GET | `/v1/hand-back` | `job.read` | @Requires |
| GET | `/v1/automations` | `automation.manage` | @Requires |
| POST | `/v1/automations` | `automation.manage` | @Requires |
| GET | `/v1/automations/{id}` | `automation.manage` | @Requires |
| DELETE | `/v1/automations/{id}` | `automation.manage` | @Requires |
| PATCH | `/v1/automations/{id}` | `automation.manage` | @Requires |
| POST | `/v1/automations/{id}/transitions` | `automation.manage` | @Requires |
| GET | `/v1/automations/{id}/history` | `automation.manage` | @Requires |
| GET | `/v1/job-templates` | `job.read` | @Requires |
| POST | `/v1/job-templates` | `firm.manage` | @Requires |
| POST | `/v1/job-templates/seed` | `firm.manage` | @Requires |
| POST | `/v1/job-templates/{id}/start` | `job.write` | @Requires |
| POST | `/v1/job-templates/generate` | `firm.manage` | @Requires |
| GET | `/v1/job-templates/{id}` | `job.read` | @Requires |
| DELETE | `/v1/job-templates/{id}` | `firm.manage` | @Requires |
| PATCH | `/v1/job-templates/{id}` | `firm.manage` | @Requires |
| POST | `/v1/job-templates/{id}/transitions` | `firm.manage` | @Requires |
| GET | `/v1/job-templates/{id}/history` | `job.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |
| POST | `/v1/jobs/{id}/transitions` | `job.write`; the service also checks per transition: approve and sendback need job.review (guard: a reviewer who is the preparer gets 403 reviewer_must_differ); file needs job.file with input {nraNumber, filedAt} (and, with firm.filer_check on, a filing power for the job's entity: 403 filer_not_authorised); reopen needs job.file | @Requires |
| GET | `/v1/templates` | `firm.read` | @Requires |
| POST | `/v1/templates` | `firm.manage` | @Requires |
| GET | `/v1/templates/fields` | `firm.read` | @Requires |
| POST | `/v1/templates/seed` | `firm.manage` | @Requires |
| POST | `/v1/templates/preview` | `firm.read` | @Requires |
| GET | `/v1/templates/uses` | `firm.read` | @Requires |
| GET | `/v1/templates/{id}` | `firm.read` | @Requires |
| PUT | `/v1/templates/{id}` | `firm.manage` | @Requires |
| GET | `/v1/templates/{id}/versions/{version}` | `firm.read` | @Requires |
| POST | `/v1/templates/{id}/archive` | `firm.manage` | @Requires |
| POST | `/v1/templates/{id}/restore` | `firm.manage` | @Requires |
| POST | `/v1/templates/{id}/render` | `firm.read` | @Requires |
| POST | `/v1/jobs/{jobId}/templates/{templateId}/render` | `job.read` | @Requires |
| POST | `/v1/jobs/{jobId}/templates/{templateId}/apply` | `job.write` | @Requires |
| GET | `/v1/calendar` | `job.read` | @Requires |
| POST | `/v1/calendar/meetings` | `meeting.write` | @Requires |
| GET | `/v1/calendar/meetings/{id}` | `job.read` | @Requires |
| PUT | `/v1/calendar/meetings/{id}` | `meeting.write` | @Requires |
| POST | `/v1/calendar/meetings/{id}/cancel` | `meeting.write` | @Requires |
| POST | `/v1/calendar/meetings/{id}/response` | `job.read` | @Requires |
| POST | `/v1/calendar/rsvp` | none (anonymous: the signed link token mailed to the invited person is the proof; it records one answer for one meeting) | @NoPermission |
| GET | `/v1/booking/settings` | `job.read` | @Requires |
| PUT | `/v1/booking/settings` | `firm.manage` | @Requires |
| PUT | `/v1/booking/hours/{memberId}` | `meeting.write` | @Requires |
| GET | `/v1/portal/booking/slots` | `portal.message` | @DecidedInService |
| GET | `/v1/portal/booking/meetings` | `portal.message` | @DecidedInService |
| POST | `/v1/portal/booking/meetings` | `portal.message` | @DecidedInService |
| POST | `/v1/portal/booking/meetings/{id}/reschedule` | `portal.message` | @DecidedInService |
| POST | `/v1/portal/booking/meetings/{id}/cancel` | `portal.message` | @DecidedInService |

Back to [permissions](README.md).
