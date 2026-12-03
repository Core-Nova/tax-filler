# Endpoint permissions

<!-- GENERATED from contracts/openapi/*.yaml and the Kotlin controllers by scripts/check-contracts.mjs.
     Do not edit: change the contract (`x-permission`) or the controller and run `pnpm contracts:matrix`. -->

What every operation needs, from `x-permission` in each contract ([rules](README.md#endpoint-matrix)).
"(in person)": the owner only, never a delegate or staff. "Declared in code" is what the Kotlin controller
declares (`pnpm contracts:check` fails when it differs from the contract): `@Requires` (checked before the
handler), `@DecidedInService` (checked in the service, which needs the record from elsewhere or filters a list),
`@NoPermission`, "framework" (served by Spring: actuator, OIDC, form login), "not compared" (BFF, document-service).

## audit-service ([audit.yaml](../openapi/audit.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/audit/me` | `audit.read.own` | @Requires |
| GET | `/v1/audit/chain/{day}` | `audit.read.all` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## tax-filler BFF ([bff.yaml](../openapi/bff.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | none (liveness or readiness probe; no data) | not compared |
| GET | `/api/v1/flags` | none (client flag values; the same for everyone in a segment, no stored user data) | not compared |
| POST | `/api/v1/estimate` | none (anonymous: public estimate without an account; nothing stored) | not compared |
| GET | `/api/v1/home` | `case.read` | not compared |
| GET | `/api/v1/auth/login` | none (anonymous: starts the sign-in redirect) | not compared |
| GET | `/api/v1/auth/callback` | none (anonymous: finishes the sign-in redirect) | not compared |
| POST | `/api/v1/auth/logout` | none (ends the caller's own session) | not compared |
| POST | `/api/v1/auth/register` | none (anonymous: relays registration to identity-service) | not compared |
| POST | `/api/v1/auth/verify-email` | none (anonymous: the e-mail link token is the proof) | not compared |
| POST | `/api/v1/auth/password-reset/requests` | none (anonymous: always answers the same) | not compared |
| POST | `/api/v1/auth/password-reset/confirm` | none (anonymous: the reset link token is the proof) | not compared |
| GET | `/api/v1/me` | none (the caller's own session (who is signed in, CSRF token); no stored user data) | not compared |
| GET | `/api/v1/cases` | `case.read` | not compared |
| POST | `/api/v1/cases` | `case.manage` (in person) | not compared |
| GET | `/api/v1/cases/{id}` | `case.read` | not compared |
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
| GET | `/api/v1/cases/{id}/documents/fields/{docType}` | `document.read` | not compared |
| GET | `/api/v1/cases/{id}/documents/{documentId}/values` | `document.read` | not compared |
| POST | `/api/v1/cases/{id}/documents/{documentId}/manual` | `case.write` + `document.upload` | not compared |
| GET | `/api/v1/cases/{id}/details` | `case.read`; `?reveal=egn` also needs `case.personal.reveal` (in person) | not compared |
| PUT | `/api/v1/cases/{id}/details` | `case.write` | not compared |
| GET | `/api/v1/cases/{id}/missing` | `case.read` | not compared |
| GET | `/api/v1/cases/{id}/review` | `case.read` | not compared |
| POST | `/api/v1/cases/{id}/prepare` | `filing.prepare` | not compared |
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
| GET | `/api/admin/usage/summary` | `usage.read` | not compared |
| GET | `/api/admin/usage/daily` | `usage.read` | not compared |
| GET | `/api/admin/usage/funnel` | `usage.read` | not compared |
| GET | `/api/v1/account/sessions` | `account.manage` (in person) | not compared |
| DELETE | `/api/v1/account/sessions/{id}` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/sessions/sign-out-everywhere` | `account.manage` (in person) | not compared |
| POST | `/api/v1/account/deletion` | `account.delete` (in person) | not compared |
| GET | `/api/v1/account/export` | `account.export` (in person) | not compared |
| GET | `/api/v1/account/data-access` | `audit.read.own` | not compared |
| GET | `/api/v1/delegations` | `grant.read.own` | not compared |
| POST | `/api/v1/delegations/invitations` | `grant.create` (in person) | not compared |
| DELETE | `/api/v1/delegations/invitations/{id}` | `grant.create` (in person) | not compared |
| POST | `/api/v1/delegations/invitations/accept` | `grant.accept` (in person) | not compared |
| DELETE | `/api/v1/delegations/{id}` | `grant.revoke`; decided by identity-service per record (the accountant holding the grant may end it too) | not compared |
| GET | `/api/v1/clients` | `grant.read.own` | not compared |
| POST | `/api/v1/clients/{grantId}/session` | `grant.use` | not compared |
| DELETE | `/api/v1/clients/{grantId}/session` | none (drops the caller's own acting context in the BFF session; touches no stored user data) | not compared |
| GET | `/api/admin/system/versions` | `admin.system.versions` | not compared |
| GET | `/version` | none (build identity only; no data) | not compared |

## document-service ([document.yaml](../openapi/document.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/documents` | `document.read` | not compared |
| POST | `/v1/documents` | `document.upload` | not compared |
| POST | `/v1/documents/{documentId}/complete` | `document.upload` | not compared |
| GET | `/v1/documents/{documentId}` | `document.read` | not compared |
| DELETE | `/v1/documents/{documentId}` | `document.upload` | not compared |
| GET | `/v1/documents/{documentId}/pages/{page}.png` | `document.read` | not compared |
| GET | `/health/live` | none (liveness or readiness probe; no data) | not compared |
| GET | `/health/ready` | none (liveness or readiness probe; no data) | not compared |
| GET | `/v1/users/me/export` | `account.export` (in person) | not compared |
| GET | `/version` | none (build identity only; no data) | not compared |

## filing-service ([filing.yaml](../openapi/filing.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| GET | `/v1/cases` | `case.read`; decided case by case; a delegate sees only the granted tax years | @DecidedInService |
| POST | `/v1/cases` | `case.manage` (in person); a delegated token gets 403 `owner_in_person_required` | @Requires |
| GET | `/v1/cases/{id}` | `case.read` | @Requires |
| POST | `/v1/cases/{id}/transitions` | `case.write`; `awaiting_client_approval` also needs `filing.prepare`; `approved` and the send-back `filing.approve` (in person); `abandoned` `case.manage` (in person); `ready_for_review` and `awaiting_client_approval` read the missing list (`case.read`) | @Requires |
| GET | `/v1/cases/{id}/interview` | `case.read` | @Requires |
| PUT | `/v1/cases/{id}/answers/{key}` | `case.write` | @Requires |
| GET | `/v1/cases/{id}/documents/required` | `document.read` | @Requires |
| GET | `/v1/cases/{id}/documents` | `document.read` | @Requires |
| GET | `/v1/cases/{id}/proposals/{documentId}` | `document.read` | @Requires |
| POST | `/v1/cases/{id}/proposals/{documentId}/confirm` | `case.write` + `document.upload` | @Requires |
| GET | `/v1/cases/{id}/documents/fields/{docType}` | `document.read` | @Requires |
| GET | `/v1/cases/{id}/documents/{documentId}/values` | `document.read` | @Requires |
| DELETE | `/v1/cases/{id}/documents/{documentId}` | `case.write` + `document.upload` | @Requires |
| POST | `/v1/cases/{id}/documents/{documentId}/manual` | `case.write` + `document.upload` | @Requires |
| GET | `/v1/cases/{id}/details` | `case.read`; `?reveal=egn` also needs `case.personal.reveal` (in person) | @Requires |
| PUT | `/v1/cases/{id}/details` | `case.write` | @Requires |
| GET | `/v1/cases/{id}/details/children` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/computation` | `case.read` | @Requires |
| GET | `/v1/cases/{id}/missing` | `case.read` | @Requires |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

## identity-service ([identity.yaml](../openapi/identity.yaml))

| Method | Path | Permission | Declared in code |
| --- | --- | --- | --- |
| POST | `/v1/users` | none (anonymous: registration creates an account and reads no stored data) | @NoPermission |
| POST | `/v1/users/verify` | none (anonymous: the e-mail link token is the proof) | @NoPermission |
| POST | `/v1/password-reset/requests` | none (anonymous: always answers the same, whether the e-mail exists or not) | @NoPermission |
| POST | `/v1/password-reset/confirm` | none (anonymous: the reset link token is the proof) | @NoPermission |
| GET | `/v1/users/me` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me` | `account.delete` (in person) | @Requires |
| GET | `/v1/users/me/export` | `account.export` (in person) | @Requires |
| GET | `/v1/users/me/mfa` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/enrol` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/activate` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/mfa/recovery-codes` | `account.manage` (in person) | @Requires |
| GET | `/v1/users/me/sessions` | `account.manage` (in person) | @Requires |
| DELETE | `/v1/users/me/sessions/{sessionId}` | `account.manage` (in person) | @Requires |
| POST | `/v1/users/me/sessions/sign-out-everywhere` | `account.manage` (in person) | @Requires |
| GET | `/v1/admin/users` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/lock` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/unlock` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/resend-verification` | `admin.users.read` | @Requires |
| POST | `/v1/admin/users/{id}/sign-out-everywhere` | `admin.users.read` | @Requires |
| GET | `/v1/admin/break-glass` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass` | `breakglass.request` | @Requires |
| POST | `/v1/admin/break-glass/{id}/approve` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass/{id}/reject` | `breakglass.approve` | @Requires |
| POST | `/v1/admin/break-glass/{id}/token` | `breakglass.request` | @Requires |
| PUT | `/v1/admin/users/{id}/roles` | `admin.users.roles` | @Requires |
| GET | `/v1/admin/users/{id}/sessions` | `admin.users.read` | @Requires |
| GET | `/v1/users/{id}/erasure` | `admin.users.read` | @Requires |
| GET | `/v1/delegations` | `grant.read.own` | @Requires |
| DELETE | `/v1/delegations/{id}` | `grant.revoke`; decided in the service per record (the accountant holding the grant may end it too) | @DecidedInService |
| POST | `/v1/delegations/invitations` | `grant.create` (in person) | @Requires |
| DELETE | `/v1/delegations/invitations/{id}` | `grant.create` (in person) | @Requires |
| POST | `/v1/delegations/invitations/accept` | `grant.accept` (in person) | @Requires |
| POST | `/v1/authz/check` | none (asks about the caller's own token; reads no stored record and answers only allow or deny) | @NoPermission |
| GET | `/login` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login` | none (sign-in form post handled by Spring Security; no token yet) | framework (no controller) |
| GET | `/login/otp` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| GET | `/login/otp/enrol` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp/enrol` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
| POST | `/login/otp/done` | none (sign-in page or step for the browser before any token; no stored data) | @NoPermission |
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
| POST | `/v1/{year}/interview/next` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/interview/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{year}/questions` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{year}/documents/required` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| GET | `/v1/{year}/documents/fields/{docType}` | none (rule pack data (questions, document fields); no user data) | @NoPermission |
| POST | `/v1/{year}/compute` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/validate` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/{year}/missing` | none (stateless computation on the request body; tax-engine stores and reads no user data) | @NoPermission |
| POST | `/v1/estimate` | none (anonymous: public estimate without an account; no case, no principal, no storage) | @NoPermission |
| GET | `/actuator/health/liveness` | none (liveness or readiness probe; no data) | framework (no controller) |
| GET | `/version` | none (build identity only; no data) | framework (no controller) |

Back to [permissions](README.md).
