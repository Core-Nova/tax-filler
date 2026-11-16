---
name: svc-identity-service
description: Contract and rules for the user service — accounts, authentication, roles (tax user, accountant), the accountant network and delegation grants. Use when touching login, tokens, permissions or anything where one person accesses another's tax data.
---

# identity-service

**Stack:** Kotlin, Spring Boot, Spring Authorization Server (OIDC), PostgreSQL.

## Responsibilities

- Registration, email/phone verification, login, logout, account recovery.
- Credentials: passkeys (WebAuthn) preferred; password (Argon2id) + TOTP or
  SMS code as second factor. Accountants must have a second factor.
- OIDC provider: authorization-code flow with PKCE for web and mobile. Access
  tokens are JWTs (10 min); refresh tokens rotate and are revocable.
- Roles and accountant verification.
- The accountant network: invitations, grants, revocation.
- Consents (terms, privacy, marketing) with version and timestamp.
- GDPR: export and erasure requests fan out from here as events.

## Model

```
user(id, email, phone, status, created_at)
role_assignment(user_id, role)            -- TAX_USER | ACCOUNTANT | SUPPORT | ADMIN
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
