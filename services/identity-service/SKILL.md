---
name: svc-identity-service
description: Contract and rules for the user service — accounts, authentication, roles (tax user, accountant), the accountant network and delegation grants. Use when touching login, tokens, permissions or anything where one person accesses another's tax data.
---

# identity-service

**Stack:** Kotlin, Spring Boot, Spring Authorization Server (OIDC), PostgreSQL.

**Builds alone:** `.\gradlew.bat :services:identity-service:check`; it depends on `libs/*` only, never on another service, and CI runs it only when it or a lib it uses changes.

## Contracts

- [openapi/identity.yaml](../../contracts/openapi/identity.yaml): the HTTP API (registration, sign-in steps, `/users/me`, admin API; standard OIDC endpoints listed)
- [asyncapi/events.yaml](../../contracts/asyncapi/events.yaml): the events it publishes

## Responsibilities

- Registration, email/phone verification, login, logout, account recovery.
- Credentials: passkeys (WebAuthn) preferred; password (Argon2id) + TOTP or
  SMS code as second factor. Accountants must have a second factor.
- OIDC provider: authorization-code flow with PKCE for web and mobile. Access
  tokens are JWTs (10 min); refresh tokens rotate and are revocable.
- Roles and accountant verification.
- The accountant network: invitations, grants, revocation.
- Consents (terms, privacy, marketing) with version and timestamp.
- GDPR: export and erasure requests fan out from here as events (erasure: M14, below).

## Model

```
user(id, email, phone, status, created_at)
role_assignment(user_id, role)            -- TAX_USER | ACCOUNTANT | SUPPORT | ADMIN | ANALYST
user_totp(user_id, secret_cipher, confirmed, last_step, failed_attempts, locked_until)
recovery_code(id, user_id, code_hash, used_at)
accountant_profile(user_id, firm_name, eik, verified_at, verified_by)
invitation(id, accountant_id, code_hash, expires_at, accepted_by)
delegation(id, taxpayer_id, accountant_id, scopes[], tax_years[],
           granted_at, expires_at, revoked_at)
consent(user_id, kind, version, given_at)
```

A user can hold both roles: an accountant also files their own return.
Personal tax identifiers (ЕГН) are **not** stored here; they belong to the tax
case in filing-service.

## Authorization model

Two layers, both required:

1. **Role** — what kind of actions the caller may perform at all.
2. **Relationship** — whose data. A tax user may act on their own cases. An
   accountant may act on a taxpayer's case only under a live `delegation` whose
   scopes and tax years cover the action.

Delegation scopes: `case:read`, `case:write`, `documents:read`,
`documents:write`, `filing:prepare`. There is deliberately no scope that lets an
accountant approve on the client's behalf, change the client's credentials, or
see other accountants' work.

### Acting for a client: token exchange

The accountant's ordinary token never grants client access. To open a client's
case the BFF calls `POST /auth/token` with grant type token-exchange (RFC 8693),
naming the taxpayer. If a live delegation exists the service returns a short
(5 min) token:

```
sub: <taxpayer id>      act: { sub: <accountant id> }
scope: case:read case:write ...   tax_years: [2025]   delegation_id: ...
```

Downstream services then apply one rule: **authorize against `sub`, audit
against `act`.** Revoking the delegation stops new exchanges immediately and
publishes `delegation.revoked` so services can drop open sessions.

## API (internal unless noted)

- Public OIDC: `/auth/authorize`, `/auth/token`, `/auth/userinfo`, `/.well-known/*`
- `POST /users`, `GET /users/me`, `DELETE /users/me`
- `POST /accountants/verification`, `GET /accountants/me/clients`
- `POST /invitations`, `POST /invitations/{code}/accept`
- `GET/POST/DELETE /delegations` — taxpayer creates and revokes; accountant reads
- `POST /authz/check` — `{actor, subject, action, tax_year}` → allow/deny, for
  services that need a fresh answer rather than a token claim

## Events published

`user.registered`, `user.deleted`, `accountant.verified`, `delegation.granted`,
`delegation.revoked`, `login.failed` (for abuse detection).

## Email

identity-service sends no email itself. The verification link is requested by publishing
`notify.email.requested` (template `verify_email`, param `link`) through `libs/messaging`; the
publish runs after the transaction commits. There is no outbox yet: if NATS is away at that moment
the mail is lost and the user asks for a new link. Resend limits per account: 1 a minute and 5 a
day (counted from `one_time_token.created_at`); over the limit the endpoint answers as usual and
sends nothing. Contract: `contracts/events/notify.md`. Needs notification-service running to
deliver (see `scripts/smoke-identity.mjs`).

## Staff roles, second factor and the admin API (X10, X11, D06)

- Staff roles: `SUPPORT`, `ADMIN`, `ANALYST`. A staff account must use a second factor (TOTP): after
  the password the sign-in is held on `/login/otp` (or `/login/otp/enrol` the first time) and
  `MfaGateFilter` lets that session reach nothing else, the authorize endpoint included. Enrolment
  ends with ten single-use recovery codes (Argon2id hashes). Five wrong codes lock code checks for
  five minutes; a time step is usable once. TOTP secrets are AES-GCM encrypted with
  `IDENTITY_MFA_KEY`; the service refuses to start with the development key when the issuer is https.
- Clients: `taxfiller-bff` (users), `taxfiller-admin` (admin panel, staff only: refused at the
  authorize endpoint and again when the token is issued unless the account is staff and used the
  second factor), `taxfiller-mobile` (public, PKCE), `taxfiller-bff-service` (client credentials,
  scope `flags:read` only). Secrets: `BFF_CLIENT_SECRET`, `ADMIN_CLIENT_SECRET`,
  `BFF_SERVICE_CLIENT_SECRET` (the BFF's `FLAGS_CLIENT_SECRET` must match).
- Access tokens carry `roles`, `azp`, `sid` and `amr` (`["pwd"]` or `["pwd","otp","mfa"]`).
- Self-service: `GET /users/me/mfa`, `POST /users/me/mfa/enrol`, `POST /users/me/mfa/activate`,
  `POST /users/me/mfa/recovery-codes`.
- Admin API (bearer token, roles from the token): `GET /admin/users?email=` (exact, case-insensitive),
  `POST /admin/users/{id}/lock|unlock|resend-verification|sign-out-everywhere`,
  `GET /admin/users/{id}/sessions` for SUPPORT and ADMIN; `PUT /admin/users/{id}/roles` for ADMIN only
  (TAX_USER is always kept, an admin cannot drop their own ADMIN, removing a role ends the sessions).
  SUPPORT cannot act on an ADMIN account; ANALYST gets none of it. Every call, allowed or refused,
  writes one `audit.admin` log line with actor, action, target id and outcome, never the email.
- Sessions are the in-memory authorization store indexed by user; they are lost on restart (D11).
- Development: with profile `dev` or `local`, `DevSeedRunner` makes admin@, support@ and
  analyst@example.test with random passwords in the git-ignored `dev-admins.env`.

## Rules

- A grant is always created by the taxpayer, never by the accountant.
- Grants expire by default at the end of the filing season they were made for.
- Login and recovery endpoints return identical responses for known and unknown
  accounts.
- Never log tokens, codes or full email addresses.

## Tests

- Property tests on the authorization matrix: for random (role, delegation state,
  scope, tax year, action) the decision equals a reference table.
- Revocation: an exchanged token is refused within its lifetime after revocation
  wherever `authz/check` is used; measured end to end.
- OIDC conformance suite against the provider.
- See `skills/design/testing` for the cross-tenant access suite.

## Usage events

Publishes `user.registered` (account created) and `user.verified` (first successful use of the email
link) on stream `IDENTITY`, payload `userId` only, after the transaction commits
(`UsageEventPublisher`). Contract: `contracts/events/usage.md`. A failed publish is logged without
personal data and never fails the request.

## Account deletion and erasure (M14)

- `DELETE /users/me {password}`: the owner in person only (a token with `act` gets 403
  `delegated_token_refused`); the current password is typed again because access tokens carry no
  `auth_time`. Wrong passwords count like failed sign-ins (five lock it for 15 minutes, 429).
  Answers 202 `{status: "erasure_started", deletedAt}`; 409 `already_deleted` on a repeat.
- One transaction: `app_user` becomes a tombstone (status `deleted`, `deleted_at`, email
  `deleted:<id>`, unusable password hash); one-time links, consents, TOTP secret, recovery codes and
  roles are deleted; `user.deleted {eventId, occurredAt, userId}` goes to the outbox (`outbox_event`,
  `libs/messaging` `JdbcOutboxStore` + `OutboxRelay`, every 2 s). Then all sessions (refresh tokens)
  are revoked. Already issued access tokens live out their 10 minutes. No hash of the address is kept:
  the address can be registered again at once.
- Confirmations: durable `identity-erasure-completed` reads `user.erasure_completed {userId, service}`
  into `user_erasure(user_id, service, confirmed_at)`, once per service, only for deleted accounts and
  for services in `taxfiller.identity.erasure.expected-services` (`ERASURE_EXPECTED_SERVICES`).
- `GET /users/{id}/erasure` (SUPPORT, ADMIN; audited) lists each expected service with its
  confirmation time and `complete`.
- Tests switch the relay and the consumer off (`src/test/resources/application.properties`).
