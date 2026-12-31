---
name: svc-identity-service
description: Contract and rules for the user service — accounts, authentication, roles (tax user, accountant), the accountant network, delegation grants and firm tenancy (firms, members, invitations, the active firm in the token). Use when touching login, tokens, permissions or anything where one person accesses another's tax data.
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
- Consents (terms, privacy notice, V13 health data) with version, decision, channel and time; append-only history (D15, "Consents" below).
- GDPR: export and erasure requests fan out from here as events (erasure: M14, below).

## Model

```
user(id, email, phone, status, created_at)
role_assignment(user_id, role)            -- TAX_USER | ACCOUNTANT | SUPPORT | ADMIN | ANALYST
user_totp(user_id, secret_cipher, confirmed, last_step, failed_attempts, locked_until)
recovery_code(id, user_id, code_hash, used_at)
accountant_profile(user_id, display_name, registration_number, status pending|verified|rejected|suspended,
                   submitted_at, decided_by, decided_at, decision_reason, updated_at)            -- V16, N01
delegation_invitation(id, client_user_id, accountant_email_hash, code_hash, scopes[], tax_years[], countries[],
                      grant_expires_at, expires_at, status, created_at, accepted_at, grant_id)      -- V8, PV10
delegation_grant(id, client_user_id, accountant_user_id, scopes[], tax_years[], countries[], expires_at,
                 status, created_at, revoked_at, revoked_by, invitation_id,                          -- V8, PV10
                 grantee_kind accountant|firm, firm_id)                                              -- V10, AX04
firm(id, name, default_language, timezone, mail_domain, version, created_by, created_at, updated_at)  -- V10, AX04
membership(id, firm_id, user_id, roles[] firm role keys, status active|inactive, team, version, joined_at,
           deactivated_at, handover_to)                                                         -- V10, unique (firm, user)
firm_invitation(id, firm_id, email_hash, code_hash, roles[], status, expires_at, created_by, created_at,
                accepted_by, accepted_at, version)                                              -- V10
contact_invitation(id, firm_id, portal_access_id, email_hash, code_hash, status open|accepted|cancelled, expires_at,
  created_by, created_at, accepted_by, accepted_at) -- V12
portal_contact(firm_id, portal_access_id, account_id, active, changed_at) -- V12, practice-service's portal accesses
absence(id, firm_id, membership_id, starts_on, ends_on, cover_membership_id, version, created_by, created_at) -- V10
app_user.active_firm_id                                                                        -- V10: the token's `ws`
app_user.tier personal|accountant                                                              -- V19, AC02: derived, see "Account tiers"
workspace(id, kind solo|firm, firm_id (= id for a firm), name, created_by, created_at)          -- V20, AC03, see "Workspaces"
workspace_member(workspace_id, user_id, role owner|preparer|viewer, added_at)                   -- V20: solo workspaces only
taxpayer(id, kind self|managed, owner_user_id, workspace_id, claimed_by_user_id, created_at, archived_at) -- V21, AC01, see "Taxpayers"
managed_client(taxpayer_id, workspace_id, display_name_cipher, email_cipher, email_hash, created_by, created_at, invited_at, claimed_at) -- V22, AC06, see "Managed clients"
client_claim(id, taxpayer_id, email_hash, code_hash, status open|used|cancelled, expires_at, created_by, created_at, used_at) -- V22, AC06
consent(user_id, kind, version, given_at)                    -- legacy (V1): still written for given consents until a later release drops it
consent_record(id, user_id, purpose, version, decision given|withdrawn, channel web|app|null, decided_at) -- V18, D15, append-only
legal_change_notice(user_id, document, version, notified_at) -- V26, V07: who was told about a material version, once each
app_user.inactivity_since                                    -- V28, V17: inactivity is counted from here at the earliest
inactivity_warning(user_id, warned_at, delete_after)         -- V28, V17: the open warning before an inactivity purge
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
publishes `identity.grant.revoked.v1` (the design's `delegation.revoked`); services that decide on delegated tokens
keep a revoked-grant cache from it (PV11) and refuse the grant at once with `grant_expired`.

## API (internal unless noted)

- Public OIDC: `/auth/authorize`, `/auth/token`, `/auth/userinfo`, `/.well-known/*`
- `POST /v1/users`, `GET /v1/users/me`, `DELETE /v1/users/me`
- `POST /v1/password-reset/requests`, `POST /v1/password-reset/confirm`: public, password reset (D12)
- `GET /v1/users/me/sessions`, `DELETE /v1/users/me/sessions/{id}`, `POST /v1/users/me/sessions/sign-out-everywhere` — own sessions (D11);
  `POST /v1/users/me/sessions/sign-out-others`, `POST /v1/users/me/reauthentication/password` — G17, "Recent sign-in" below
- `POST /v1/users/me/password`, `POST /v1/users/me/email-change`, `POST /v1/users/me/email-change/confirm` — G17a, "Changing the
  password and the e-mail" below
- Account tier (AC02, section "Account tiers" below): `GET /v1/users/me/tier`, `POST /v1/users/me/tier/upgrade|downgrade`
- Accountant verification (N01, section "Accountant profile and verification" below): `GET|POST /v1/users/me/accountant-profile`,
  `GET /v1/admin/accountants`, `POST /v1/admin/accountants/{userId}/approve|reject|suspend`
- Delegation (PV10, section "Delegation" below): `POST /v1/delegations/invitations`, `DELETE /v1/delegations/invitations/{id}`,
  `POST /v1/delegations/invitations/accept`, `GET /v1/delegations`, `DELETE /v1/delegations/{id}`; token exchange at `/oauth2/token`
- `POST /v1/authz/check` (D18): `{permission, resource}` -> the decision for the caller's own token
- Workspaces (AC03, section "Workspaces" below): `GET /v1/workspaces`, `GET /v1/workspaces/{id}`
- Taxpayers (AC01, section "Taxpayers" below): `GET /v1/taxpayers/me`
- Managed clients (AC06, section "Managed clients" below): `GET|POST /v1/workspaces/{id}/clients`,
  `POST /v1/workspaces/{id}/clients/{taxpayerId}/archive|unarchive|invite`; public `POST /v1/client-claims/accept`
- Legal documents (V05, section "Legal documents" below): public `GET /v1/legal`, `GET /v1/legal/{document}?lang=bg|en` (Markdown)
- Firm tenancy (AX04, section "Firm tenancy" below): `/v1/firms`, `/v1/firms/current`, `/v1/users/me/firms`,
  `/v1/users/me/active-firm`, `/v1/members`, `/v1/invites`, `/v1/contact-invites`, `/v1/absences`

**Access per endpoint (PV07).** Every controller method declares it, and `pnpm contracts:check` compares it with
`x-permission` in identity.yaml ([endpoint matrix](../../contracts/permissions/endpoints.md)): the account itself
(`GET /v1/users/me`, second factor, own sessions) is `@Requires("account.manage", resource = SELF)`, held by the owner in
person only (a delegated token gets 403 `owner_in_person_required`); `DELETE /v1/users/me` is `account.delete`, the export
`account.export`; registration, e-mail verification, password reset, the sign-in pages and the legal documents are
`@NoPermission`.

## Events published

`user.registered`, `user.verified`, `user.deleted`, `user.login_failed` (the design name is `login.failed`, for abuse
detection), `identity.grant.created.v1`, `identity.grant.revoked.v1` (PV10; the design names were `delegation.granted` and
`delegation.revoked`; stream `GRANTS`), the firm events `identity.firm.created.v1` and `identity.member.joined|deactivated|absence_set|absence_removed.v1`
(AX04, stream `MEMBERS`), `identity.taxpayer.created|archived|unarchived|claimed.v1` (AC06, stream `TAXPAYERS`, ids
only: taxpayer, workspace, actor), `accountant.verified` (not built: N01 decisions are recorded in the `audit.admin` log and as
decision records, no event has a consumer yet). All but the last are outbox events (see "Account events:
the outbox").

## Email

identity-service sends no email itself. The verification link is requested with the command
`notify.email.requested` (template `verify_email`, param `link`; V15: plus `terms_version`, `terms_link`,
`privacy_version` and `privacy_link`, the versions of the terms and the privacy notice the account accepted, each with
`<web app>/legal/<document>`). `UserService` reads them through `SignUpConsents.acceptedVersions` (`ConsentService`: the
newest decision on the purpose naming each document, when it is a consent) at sign-up, at a repeated sign-up of an
unverified address and at the admin resend; an account with no consent on record (old data, a client that did not ask)
gets the e-mail without them, never a failure. Since OP18 the command is written to
the identity outbox (`outbox_event`, `OutboxEmailChannel`) in the transaction that creates the account
or the token, and the outbox relay publishes it (creation order, retry with backoff, NOTIFY stream made
sure of by `identityStreamPublisher`). So sign-up answers 202 while NATS is away, a rolled-back
registration sends nothing, and the mail goes out when the broker is back. The row id is the command's
`messageId`: the relay publishes it as `Nats-Msg-Id`, and notification-service's message log skips a
`messageId` it already handled, so a row published twice sends one mail. The payload holds the address and
the link (needed to deliver; never logged) only until the row is published: see "Link retention" below.
Resend limits per account: 1 a minute and 5 a
day (counted from `one_time_token.created_at`); over the limit the endpoint answers as usual and
sends nothing. Contract: `contracts/events/notify.md`. Needs notification-service running to
deliver (see `scripts/smoke-identity.mjs`).

Since OP21 every other e-mail notifier goes the same way (`outboxEmailChannel`, wired in `NotifyConfig`,
`ApprovalLinkConfig`, `BreakGlassConfig`, `SecurityNoticeConfig`): the delegation, firm and portal invitations, the client
claim, the approval link and its code, the break-glass notice, the security notices (`password_changed`, `new_sign_in`,
`two_factor_changed`, `sign_in_method_changed`, `email_changed_notice`) and the e-mail change confirmation. Each is asked for
inside the transaction that changes the state (the service methods are `@Transactional`; `SignInService.completed`, called
from the sign-in success handler, got its own transaction in OP21 so the new-device notice commits with the device row), so
no request depends on the broker and a rolled-back change mails nothing. The after-commit channel is gone. Two commands
still publish themselves: the phone code text (`notify.sms.requested`, after commit, see "Phone number") and the legal
change notices (`terms_changed`, a background job that claims and publishes per account in one transaction, with a
message id derived from document, version and account, see V07).

Link retention (OP21): `NotifyOutboxCleanupService` (`NotifyOutboxRepository`, scheduled by `NotifyOutboxCleanupScheduler`
every `taxfiller.identity.outbox.notify-cleanup-interval`, default `PT1M`, on and off with the relay) replaces the payload of
every published `notify.*` row with `{}` once it has been published for `notify-payload-keep-seconds` (default 0), so the
address and the plain link or code live in the outbox only until the relay has handed them to the broker (within about a
minute after). The row itself (id, subject, timestamps, attempts) stays for de-duplication and the outbox meters until the
relay's purge after the normal retention (7 days), as every other subject's rows. Unpublished rows are never touched, and
other subjects keep their payload. The cleanup logs a count only. Service-level on purpose: `libs/messaging`'s purge stays
generic.

## Password reset (D12)

`PasswordResetController` -> `PasswordResetService` -> `PasswordResetRepository` (+ `PasswordResetRateLimiter`). Contract:
`contracts/openapi/identity.yaml`.

- `POST /v1/password-reset/requests {email}`: always 202 `{"status":"reset_requested"}` for every address, verified or not, deleted or
  not, over a limit or not (no account enumeration). The service generates and hashes a token and runs the limiter and the account
  lookup for every address, so the work is the same; the only extra work for a real account is three small writes (the token, the
  older tokens, the outbox row) (timing is "constant-ish", not constant).
- Token: 32 random bytes (`OneTimeTokens`, base64url, 43 characters), stored as SHA-256 in `one_time_token` with purpose
  `reset_password`, expiry 30 minutes (`taxfiller.identity.password-reset.token-minutes`), single use (`used_at`), checked against
  the injected `Clock`. A new request marks every older open reset token of that account as used.
- Email: `notify.email.requested`, template `password_reset`, param `link` = `PUBLIC_BASE_URL/reset-password?token=...` (the base URL
  of the verification mail), reason `password_reset.requested`, locale `taxfiller.identity.default-locale`. Through the identity
  outbox like the verification mail (OP18, `OutboxEmailChannel`): the request answers 202 while NATS is away and the mail goes out
  when the relay can publish. The outbox row holds the plain link (the `one_time_token` row only its hash) until the row is published;
  the cleanup then blanks it (OP21, "Link retention" under Email); the token itself expires after 30 minutes.
- Limits (`rate_limit_hit` table, hashed keys, window `window-minutes` = 60): `per-address-limit` 3 and `per-ip-limit` 10; over a limit
  nothing is sent and the answer is the same. Unknown addresses count too. The IP comes from `X-Client-Ip` (the BFF sets it), else the
  socket address. Known weakness: someone who keeps asking for a victim's address uses up that address's three requests per hour (the
  victim still gets those mails, so a reset works, but a fourth is held until the window moves on).
- `POST /v1/password-reset/confirm {token, newPassword}`: 204 or 400 `invalid_token` / `weak_password`. Token first, then the registration
  password rules (`UserService.isAcceptablePassword`); a weak password rolls back, so the link survives a typing mistake. Success: new
  Argon2id hash, token used, other open reset tokens ended, `failed_logins` and `locked_until` cleared (an admin lock, status
  `locked`, stays), `UserSessions.revokeAll` (refresh tokens; access tokens live out their 10 minutes). The second factor is untouched,
  so a staff account still needs it at the next sign-in. No user event is published (none is designed in `usage.md`).
- Never logged: token, address, password. Log lines carry the user id only.

## Staff roles, second factor and the admin API (X10, X11, D06)

- Staff roles: `SUPPORT`, `ADMIN`, `ANALYST`. A staff account must use a second factor (TOTP): after
  the password the sign-in is held on `/login/otp` (or `/login/otp/enrol` the first time) and
  `MfaGateFilter` lets that session reach nothing else, the authorize endpoint included. Enrolment
  ends with ten single-use recovery codes (Argon2id hashes). Five wrong codes lock code checks for
  five minutes; a time step is usable once. TOTP secrets are AES-GCM encrypted with
  `IDENTITY_MFA_KEY`; the service refuses to start with the development key when the issuer is https.
  P07: with `IDENTITY_MFA_KEYS` (`kid:base64key,...`, active `IDENTITY_MFA_KEY_ACTIVE`) new values are stored as
  `kid:base64` (`KeyedSecretCipher`; the same cipher seals managed clients' label and address) and the passphrase only
  opens older, unprefixed values (key id `legacy`); the re-seal job (`KeyRotationConfig`, every 5 min,
  `taxfiller.identity.crypto.*`) moves `user_totp` and `managed_client` values to the active key, so the key rotates
  without anybody enrolling again (runbook 5.2, test `KeyRotationTest`).
- Clients: `taxfiller-bff` (users), `taxfiller-admin` (admin panel, staff only: refused at the
  authorize endpoint and again when the token is issued unless the account is staff and used the
  second factor), `taxfiller-mobile` (the phone app, public, PKCE; section "The phone app: public client (G10)"), `taxfiller-bff-service` (client credentials,
  scope `flags:read` only), `taxfiller-notification-service` (client credentials, scope `contact-points:read` only),
  `taxfiller-filing-service` (client credentials, scopes `deadlines:read` (P06) and `plan-performance:write` (V37,
  billing-service), one per token), `taxfiller-conversation-service`
  (client credentials, scopes `contacts:match` (AF14) and `files:ingest` (AF14a), one per token so `aud` stays one service; registered only while `CONVERSATION_SERVICE_CLIENT_SECRET` is
  set, so an environment without firm mail starts as before), `taxfiller-document-service` (client credentials, scope
  `flags:read` only, tokens for admin-service only: document-service's flag snapshot; registered only while
  `DOCUMENT_SERVICE_CLIENT_SECRET` is set, document-service reads the same value as `FLAGS_CLIENT_SECRET`),
  `taxfiller-practice-service` (AF56, client credentials, scope `signups:read` only; registered only while
  `PRACTICE_SERVICE_CLIENT_SECRET` is set, practice-service reads the same value), `taxfiller-work-service` (client
  credentials, scopes `documents:required` (AF58, filing-service) and `deadlines:read` (AF59, tax-engine), one per token;
  registered only while `WORK_SERVICE_CLIENT_SECRET` is set). Secrets:
  `BFF_CLIENT_SECRET`, `ADMIN_CLIENT_SECRET`, `BFF_SERVICE_CLIENT_SECRET` (the BFF's `FLAGS_CLIENT_SECRET` must match),
  `NOTIFICATION_SERVICE_CLIENT_SECRET`, `FILING_SERVICE_CLIENT_SECRET`, `CONVERSATION_SERVICE_CLIENT_SECRET` and `DOCUMENT_SERVICE_CLIENT_SECRET` (the service reads the same value; the development
  value is refused behind https).
- Machine tokens (P06, [service-to-service calls](../../contracts/README.md#service-to-service-calls-p06)): `aud` is only the
  service the scopes are for (`Scopes.SERVICE_AUDIENCES` in libs/security; `taxfiller-no-service` when none is), never
  `taxfiller-api`; a machine client whose scope has no target is refused at start. identity's own resource server accepts
  only `aud` `taxfiller-api` or `identity-service` (`AudienceRequired`), so another service's machine token is 401 here.
- Access tokens carry `roles`, `azp`, `sid` and `amr` (`["pwd"]` or `["pwd","otp","mfa"]`); a firm member also `ws` and
  `ws_roles` (section "Firm tenancy").
- Self-service: `GET /v1/users/me/mfa`, `POST /v1/users/me/mfa/enrol`, `POST /v1/users/me/mfa/activate`,
  `POST /v1/users/me/mfa/recovery-codes`.
- Admin API (bearer token, roles from the token): `GET /v1/admin/users?email=` (exact, case-insensitive),
  `POST /v1/admin/users/{id}/lock|unlock|resend-verification|sign-out-everywhere`,
  `GET /v1/admin/users/{id}/sessions` for SUPPORT and ADMIN; `PUT /v1/admin/users/{id}/roles` for ADMIN only
  (TAX_USER is always kept, an admin cannot drop their own ADMIN, removing a role ends the sessions).
  SUPPORT cannot act on an ADMIN account; ANALYST gets none of it. Every call, allowed or refused,
  writes one `audit.admin` log line with actor, action, target id and outcome, never the email.
  **PV06:** the endpoints declare `@Requires("admin.users.read")` (`PUT .../roles`: `admin.users.roles`; also
  `GET /v1/users/{id}/erasure`), decided by the shared decision function: a staff role holding it, a second factor in `amr`,
  never a token with `act` (403 `staff_role_required`; no second factor: `second_factor_required`; a token not issued
  to the admin client, `azp` ≠ `taxfiller-admin`: `staff_client_required`, PV12). A refusal there is
  audited by `AuthzConfig.adminDenialAudit` with the permission key as action (`action=admin.users.read ...
outcome=refused:staff_role_required`); the old codes `support_or_admin_required` and `admin_required` are gone.
- Sessions, refresh tokens and the signing keys are in the database and survive restarts and are shared by all replicas (see "Sessions and refresh tokens" and "Signing keys").
- Development: with profile `dev` or `local`, `DevSeedRunner` makes admin@, support@ and
  analyst@example.test with random passwords in the git-ignored `dev-admins.env`.

## Rules

- A grant is always created by the taxpayer, never by the accountant.
- Grants expire by default at the end of the filing season they were made for.
- Login and recovery endpoints return identical responses for known and unknown
  accounts.
- Never log tokens, codes or full email addresses.

## Code layout (W09)

Package `bg.taxfiller.identity` holds only `IdentityApplication`; everything else sits in a layer (code guideline 1):

| Package                                | Holds                                                                                                                                                                                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controller/`                          | REST controllers and the server-rendered pages (`UserController`: `POST /v1/users`, `/v1/users/verify`, `GET /v1/users/me`)                                                                                                                                |
| `service/`                             | business rules (`UserService`: sign-up, verification, the `me` profile) and the ports they need: the mail notifiers (`VerificationNotifier`, `PasswordResetNotifier`, the invitation and claim notifiers, `ApprovalLinkNotifier`, `SecurityNotifier`, ...) |
| `repository/`                          | SQL only (`UserRepository`: accounts, roles, one-time tokens)                                                                                                                                                                                              |
| `entity/`, `dto/`, `model/`, `mapper/` | rows, request and response shapes (`UserDtos`), domain types (`UserRecord`, `UserProfile`, `TokenTimes`, `NO_PASSWORD`), pure mappers (`UserMapper`)                                                                                                       |
| `event/`                               | outbox recorders, JetStream consumers, the e-mail command senders (`EmailCommandSender` with its channel `OutboxEmailChannel`, every `Notify*Notifier`) and `LoginAttemptListener` (failed sign-in counter and lock)                                       |
| `config/`                              | `IdentityProperties`, wiring (`NotifyConfig`, ...) and the security set-up: `SecurityConfig` (both filter chains, unchanged), `PasswordSignIn` (`DatabaseUserDetailsService`, `AccountStateAfterPassword`), `TokenAudienceValidators`                      |

`ArchitectureTest` enforces the layer rules (freeze store empty), that nothing but `IdentityApplication` sits in the root,
that `@RestController`, `@Service` and `@Repository` classes sit in their layer, and that only `repository/` (and the
wiring in `config/`) touches JDBC.

## Tests

- Unit tests (TP04b, `src/test/kotlin/.../unit/`, no Spring context and no database): `UserAgentSummaryTest`, `OneTimeTokensTest` (token shape, SHA-256 hex, the tier reading of a code), `PasswordResetRateLimiterTest` (both window limits, hashed keys, nothing recorded when refused), `FirmGrantPolicyTest` (who accepts, holds, uses and ends a firm grant). Repositories are Mockito mocks.

- Event contract (TP05, `src/test/kotlin/.../contract/EventContractTest.kt`, no Spring context): the `user.*`, `identity.grant.*`, `identity.taxpayer.*`, `identity.firm.*` and `identity.member.*` from its four outbox recorders are built with a fixed clock and each payload is validated against its schema in `contracts/asyncapi/events.yaml` (after the `schemaVersion` stamp; a field the schema does not declare fails too). `EventSchemaAssert` needs `libs.json.schema.validator`. The repo-level check is `scripts/event-contracts.mjs`.

- Property tests on the authorization matrix: for random (role, delegation state,
  scope, tax year, action) the decision equals a reference table.
- Revocation: an exchanged token is refused within its lifetime after revocation
  wherever `authz/check` is used; measured end to end.
- OIDC conformance suite against the provider.
- See `skills/design/testing` for the cross-tenant access suite.

## Accountant profile and verification (N01)

Code: `AccountantProfileController` -> `AccountantProfileService` (implements `AccountantVerification`),
`AdminAccountantController` -> `AccountantVerificationService` -> `AccountantProfileRepository` (table `accountant_profile`,
V16); `AccountantMapper`, `AccountantDtos`, model `AccountantProfiles.kt`. Tests: `AccountantProfileTest`,
`AccountantBackfillTest` (runs the migrations to V15 on a schema of its own, adds rows, then V16).

- **The person** (`account.manage`, in person): `GET /v1/users/me/accountant-profile` (404 `accountant_profile_not_found`
  before the first one); `POST` `{displayName (1-120), registrationNumber? (up to 40)}` creates it or, while `pending` or
  `rejected`, replaces it; every submission is `pending` again and clears the last decision; `verified` or `suspended` is
  409 `accountant_profile_locked`. The first one needs the accountant terms accepted (`acceptances`, V46). No role comes with it. Only what the person typed is stored: no EGN, no documents.
- **Staff**: `GET /v1/admin/accountants?status=` (`admin.users.read`: SUPPORT, ADMIN; default `pending`, oldest first, 200
  at most; with the account's address). Decisions are `admin.users.roles` (ADMIN), like `PUT .../roles`, because they change
  roles; the decision function adds the second factor, the admin client and no `act`: `approve` (from `pending` or
  `suspended`) makes it `verified` (`documents_ok`) and adds ACCOUNTANT in the same transaction; `reject` (from `pending`) and
  `suspend` (from `verified`) take a reason from a closed list (`registration_not_found`, `identity_mismatch`,
  `not_an_accountant`, `incomplete`, `misconduct`, `requested_by_user`, `other`; else 400 `unknown_reason`), remove
  ACCOUNTANT and end the person's sessions. Any other move is 409 `transition_not_allowed`; one's own profile 409
  `cannot_decide_own_profile`. `decided_by` is the staff member (`sub`; staff tokens never carry `act`). Every call writes an
  `audit.admin` line (`accountant.list|approve|reject|suspend`, actor, target id, outcome), never a name or number.
- **Enforcement** (`FirmGrantPolicy`): accepting an invitation for oneself and the token exchange under an accountant grant
  need a verified profile (403 / `invalid_grant` `accountant_not_verified`, a catalogue deny reason with `workflow: true`
  because the decision function never returns it) and the ACCOUNTANT role (`permission_missing`). Firm grants are
  unchanged (they need firm membership, not the platform role).
- **Suspension keeps the grants**: they are the clients' to end, and an approval reinstates the accountant under them. Until
  then the exchange refuses at once; exchanged tokens already issued live out their 5 minutes.
- **`PUT /v1/admin/users/{id}/roles`**: ACCOUNTANT is added only when the profile is already verified (409
  `accountant_not_verified`; chosen over creating a verified profile there, so every verification is an explicit, audited
  approve of a submitted request). Removing ACCOUNTANT suspends a verified profile (`role_removed`), so role and profile
  never disagree.
- **Backfill (V16)**: every non-deleted account that held ACCOUNTANT gets a verified profile, display name `Accountant`,
  reason `migrated`, `decided_by` null.
- Account deletion erases the row (`AccountErasureRepository.DEPENDENT_TABLES`).

## Account tiers (AC02)

Code: `AccountTierController` -> `AccountTierService` -> `AccountTierRepository` (column `app_user.tier`, V19); model
`AccountTiers.kt` (`AccountTier`, `DowngradeBlock`, `TierSummary`); DTO `AccountTierDto`. Tests: `AccountTierTest`,
`AccountTierBackfillTest` (migrations to V18, old rows, then V19).

- **The tier is derived**: `accountant` exactly while the N01 profile is `verified` and the account holds ACCOUNTANT;
  `personal` otherwise (every new account). `AdminUserRepository.replaceRoles` recomputes it (`AccountTierRepository.SYNC_SQL`)
  after every role change, and every approve, reject, suspend, role change and downgrade goes through it, so tier, role and
  profile never disagree. Backfill (V19): accounts (not deleted) with a verified profile and ACCOUNTANT.
- **Upgrade** `POST /v1/users/me/tier/upgrade` (`account.manage`, in person; body as the accountant profile): the N01
  submission, `pending` until staff approve it; the tier changes only at the approval. The same request through
  `POST /v1/users/me/accountant-profile` is equivalent.
- **Downgrade** `POST /v1/users/me/tier/downgrade` (`account.manage`, in person): 409 `already_personal` for a personal
  account; 409 `downgrade_blocked_active_grants` while any client grant held as accountant (`grantee_kind` accountant) is
  active and not past its end: the grants are **not** ended for the person (they are the clients'; the accountant may
  revoke them first with `DELETE /v1/delegations/{id}`); 409 `downgrade_blocked_firm_partner` while an active partner of a
  firm (the firm needs its partner to be an accountant; hand over first). Then, in one transaction under the profile row
  lock: profile `suspended` with reason `downgraded_by_user` (`decided_by` = the person), ACCOUNTANT removed, tier
  `personal`. Sessions are not ended: the next token refresh carries `tier: personal` (at most one access-token life).
  A profile suspended this way may be sent again (a new upgrade request); a staff suspension stays locked.
- **Staff downgrade** is the N01 `POST /v1/admin/accountants/{userId}/suspend` with a listed reason (audited in
  `audit.admin`, sessions ended, grants kept); the tier follows.
- **`GET /v1/users/me/tier`**: `{tier, request (the profile or null), canDowngrade, downgradeBlockedBy}`; `GET /v1/users/me`
  also has `tier`.
- **Tokens**: every person's access token carries `tier` (`AccessTokenClaims`, recomputed at each refresh). An exchanged
  token (PV11) has no `tier` of its own (its `sub` is the client, whose tier must never open accountant features, nor the
  accountant's make the client look like one); it carries the acting person's tier as `act.tier`. Missing or unknown
  values read as `personal` everywhere. ID token and userinfo are not customised and carry no tier.
- **Enforcement**: identity checks the tier where it checked verification (`FirmGrantPolicy.accountantDenial`: accepting
  an invitation for oneself and the exchange under an accountant grant need tier `accountant`, else 403 / `invalid_grant`
  `tier_required`, the catalogue condition `tierAccountant`, AC04). The decision function reads the tier from the token
  (`Principal.tier`: `tier`, or `act.tier` on an exchanged token) for the workspace permissions (contracts/permissions,
  "Workspaces and custody"); no other service decides on it yet.

## Workspaces (AC03)

Code: `WorkspaceController` -> `WorkspaceService` -> `WorkspaceRepository` (tables `workspace`, `workspace_member`, V20);
model `Workspaces.kt` (`WorkspaceKind`, `WorkspaceRole`, `MyWorkspace`); `WorkspaceMapper`, `WorkspaceDtos`. Tests:
`WorkspaceTest`, `WorkspaceClaimTest` (flag on), `WorkspaceBackfillTest` (migrations to V19, old rows, then V20).

- **A workspace is the tenant an accountant works in, and a firm is one** (A-AX-1, "the workspace is the firm"). There
  is no second firm model: a firm's workspace row has the firm's id (`kind` `firm`, `firm_id` = `id`), written by
  `FirmRepository.insert` with the firm, and holds nothing else; name, settings and members stay in `firm` and
  `membership` (firm role keys; A-AX-1 maps owner to partner, preparer to accountant, viewer to read-only). Firm
  behaviour (AX04) is unchanged. Later tables (managed taxpayers, slots, `tax_case.workspace_id`) reference
  `workspace(id)`, so both kinds share one id space.
- **Own workspace** (`kind` `solo`): every account on the accountant tier has exactly one, with itself as `owner` in
  `workspace_member` (unique per account). It follows the tier: `WorkspaceRepository.ENSURE_OWN_SQL` runs after the tier
  recomputation in `AdminUserRepository.replaceRoles`, so a staff approval creates it; V20 backfilled accountant-tier
  accounts. It is kept when the account goes back to personal (no token names it then) and deleted with the account
  (`AccountErasureRepository.deleteDependents`). Its `name` is null: the owner's accountant display name is shown.
  `preparer` and `viewer` exist in the schema only; no endpoint adds members yet. Personal accounts have no workspace
  (their own returns are never in one).
- **API** (`account.manage`, in person, like the firm list): `GET /v1/workspaces` lists the own workspace, then the firms
  with an active membership (`{id, kind, name, roles, createdAt, active}`; portal-contact firms are not listed);
  `GET /v1/workspaces/{id}` answers only a member (anyone else, an unknown or malformed id: 404 `workspace_not_found`).
  No switching here: the active firm is still `POST /v1/users/me/active-firm`; the switcher UI is AC10/AC11.
- **The `ws` claim**: the active firm while that membership (or portal access) is active, with `ws_roles`, as before.
  Otherwise, with flag `identity.own_workspace_claim` on (default off) and on the accountant tier, the own workspace as
  `ws` **without** `ws_roles`. The flag stays off until AC04, because notification-service (preferences per firm), the
  flag targeting of the firm services and their record mappers still read `ws` as a firm id. `active` in the list is
  the workspace the next token names. AC04 (2026-12-17) gave the decision library the workspace and custodian rules but left the flag
  **off**. Every service that reads `ws` as a firm id now ignores a `ws` without `ws_roles` (`FirmClaims`,
  libs/security; each with a `SoloWorkspaceTest`), billing-service included, so the flag may go on once the owner
  decides; it stays off until then. The places: notification-service `PrincipalIds.firmOrNull`/`firmOf`; the `FlagConfig` firm targeting of billing, compliance,
  conversation, insights, practice and work; document-service `firm/access.py` flag check; the `ACTIVE_FIRM` decisions answer
  `not_found` for it (audit-service `AuditController`, insights `FirmPermissions`, the record controllers); a service deciding workspace records uses `Subjects.ofVerified` with a membership source. Tokens exchanged
  under a grant (PV11) carry no `ws`; the custodian exchange (AC05, "Custodian token exchange" below) puts `ws` = the managed
  taxpayer's workspace.
- **`ws` is a claim, not proof.** Every service authorizes on `sub` (audits on `act`); until AC04 `ws` is informational
  outside the firm rules, which already check membership (`FirmFacts.inactiveMembers`). A service that decides on `ws`
  uses libs/security `WorkspaceClaims.verified(principal, membership)` with its own membership source (the acting person:
  `act.sub`, else `sub`), never `ws` alone.

## Delegation (PV10: N02 invitations, N03 grants, N04 token exchange, D18 authz check)

Code: `DelegationController` -> `DelegationInvitationService`, `DelegationGrantService` -> `DelegationInvitationRepository`,
`DelegationGrantRepository` (V8); `DelegatedTokenService` and `config/TokenExchange.kt` (the exchange); `AuthzCheckController`
-> `AuthzCheckService`; wiring in `config/DelegationConfig.kt`. Tests: `DelegationTest`. Settings `taxfiller.identity.delegation.*`
(`invitation-days` 7, `max-grant-months` 15, `exchange-token-minutes` 5, `expiry-interval` 5 min, `zone` Europe/Sofia,
`accept-path`).

- **Firm grant by a portal contact** (AF57, flag `portal.questionnaire`, off: 404) `POST /v1/delegations/firm {firmId,
taxYear, country, scopes, lastDay?}` (`grant.create`, in person; `FirmClientGrantService`): only an active portal contact
  of the firm (else 403 `not_a_contact`). Makes a `granteeKind firm` grant for the one year and country, terms checked as an
  invitation's, `lastDay` default the longest a grant may last; `accountantUserId` is the firm's longest-standing active
  partner. A live grant to the firm covering the year, country and scopes is answered with 200 and nothing is written;
  otherwise 201 and `identity.grant.created.v1` (requests at once wait on an advisory lock on client and firm). A firm's
  grant is the firm's: deleting the account named in `accountantUserId` does not end it (`listActiveOf` matches that
  column only for `grantee_kind accountant`), and notification-service tells only the client about it. She sees it under `given` and ends it with `DELETE /v1/delegations/{id}`;
  filing-service's firm-client case checks it in her `GET /v1/delegations`.
- **Invite** `POST /v1/delegations/invitations {email, scopes, taxYears, countries?, lastDay}` (`grant.create`, owner in person):
  scopes from `Scopes.ALL_DELEGABLE`, at least one year (2020 to 2100), countries (default `BG`; each one of the countries this
  environment serves, setting `delegation.countries` / `IDENTITY_GRANT_COUNTRIES`, default `BG`, else 400 `countries_invalid`,
  AC05; services refuse a record of another country with `grant_country_mismatch`, AC04), `lastDay` from today up to 15 months ahead; the grant ends at the start of the next day in Europe/Sofia. Not oneself
  (`cannot_invite_self`). The code is 32 random bytes, single use, 7 days; only its SHA-256 is stored, and the address only as the
  SHA-256 of its trimmed lower-case form. The mail is `notify.email.requested` template `delegation_invitation` (`link` to
  `<PUBLIC_BASE_URL>/accountant/invitations/accept?code=...`, `date` the last day), through the identity outbox (OP21), filed under the client's id (the
  accountant may have no account yet). The answer is the same whether or not the address has an account.
- **Cancel** `DELETE /v1/delegations/invitations/{id}` (`grant.create` on the invitation record, loaded by `InvitationOwnerLoader`;
  another person's is 404 `invitation_not_found`).
- **Accept** `POST /v1/delegations/invitations/accept {code}` (`grant.accept`, in person). The code is in the body, not in the path the
  design named, so it never lands in access logs. Needs a verified accountant profile (403 `accountant_not_verified`, N01) and
  the ACCOUNTANT role (403 `permission_missing`); the account's address must
  hash to the invited one; an unknown, used, cancelled or run-out code, or one sent to someone else, is 404 `invitation_not_found`;
  an invitation naming a country no longer served is 409 `countries_invalid` (AC05).
  The invitation row is locked (`for update`), so a code makes one grant. Writes `identity.grant.created.v1`.
- **List** `GET /v1/delegations` (`grant.read.own`): `given` (as client), `held` (as accountant), open `invitations`.
- **Revoke** `DELETE /v1/delegations/{id}` (`@DecidedInService("grant.revoke")`): the client (in person, or a delegate under this very
  grant: `ownGrant`) or the accountant who holds it with their own token (decided as the delegate of that grant). Anyone else: 404
  `grant_not_found`, recorded as a `not_found` decision. Already ended: 204, nothing written. Writes `identity.grant.revoked.v1`
  (`reason` `revoked`, `revokedBy`). Deleting an account ends every grant it gave or holds the same way.
- **Expiry**: `GrantExpiryJob` (every replica, `for update skip locked`) marks grants past their end `expired` and writes
  `identity.grant.revoked.v1` with `reason` `expired`. Tests switch it off (`expiry-enabled=false`).
- **Token exchange** (RFC 8693) at `/oauth2/token`, only for `taxfiller-bff` (registered with the token-exchange grant type; others get
  `unauthorized_client`): `subject_token` (the accountant's own access token: still in the authorization store, issued to the same
  client, no `act`), `subject_token_type=urn:ietf:params:oauth:token-type:access_token`, `delegation_id` (the grant), optional
  `scope` (a subset). `DelegatedTokenService` decides `grant.use` for the grant's delegate (the shared decider: `grant_expired` when
  revoked or ended), plus: the grant is the caller's (else `not_found`), the caller's accountant profile is verified (else
  `accountant_not_verified`), the caller still holds ACCOUNTANT and the scopes are in the
  grant (else `permission_missing`); every answer is a decision record; a lost one refuses (`temporarily_unavailable`). The token:
  `sub` client, `act.sub` accountant (and `act.tier`, AC02), `scope` (list), `delegation_id`, `tax_years`, `countries`, `grant_exp`, `azp`, the
  accountant's `amr`, `roles` []; 5 minutes and never past the grant's end; no refresh token, no stored authorization. Refusals are
  400 `invalid_grant` with the deny reason (or `subject_token_invalid`) as `error_description`. The provider is built inside
  `SecurityConfig` and is not a bean: a single `AuthenticationProvider` bean would replace the sign-in form's user-details
  authentication. Token times use the wall clock (as Spring Authorization Server's own tokens); grant decisions use the injected
  `Clock`.
- **Revocation in identity's own decisions**: identity defines its own `PermissionGuard` whose revoked set is every grant ended
  before its planned end (`endedEarlyIds`), so `@Requires` checks and `POST /v1/authz/check` refuse a delegated token at once. Other
  services learn it from `identity.grant.revoked.v1` (PV11): filing- and submission-service through libs/messaging's
  `RevokedGrantCache`/`RevokedGrantFeed`, document-service through `docscan.events.revoked`; each instance replays the last 10
  minutes on start. admin-, audit- and notification-service decide no permission a delegate can hold, so they do not follow it.
- **`POST /v1/authz/check`** (D18, `@NoPermission`: it answers about the caller's own token and reads no stored record): body
  `{permission, resource {type, id, owner?, taxYear?, country?, locked?}}`, answer `{decision, relationship, bundle,
needsSecondApprover, reason}` (always 200); unknown permission 400 `unknown_permission`. Recorded like every decision.

## Taxpayers (AC01)

A **user** signs in; a **taxpayer** is someone a return is filed for. identity-service owns the `taxpayer` table (V21) because
it already owns custody (AC05) and the claim by sign-up (AC06) is an account matter. Code: `model/Taxpayers.kt`,
`repository/TaxpayerRepository.kt` (`JdbcTaxpayerRepository`, also the `CustodyRepository`), `service/TaxpayerService`,
`controller/TaxpayerController`. Tests: `TaxpayerTest`, `TaxpayerBackfillTest`.

- `self`: a person's own taxpayer. **Its id is the account id** (`owner_user_id = id`, a check constraint), so the token's
  `sub`, filing-service's `tax_case.taxpayer_id` and document-service's `document.taxpayer_id` already name it; no token
  changes. Created with every account (`UserRepository.insert`/`insertWithoutPassword`), backfilled by V21 for every account
  not deleted (identity cannot see which have cases), and created on first use when still missing
  (`GET /v1/taxpayers/me`, in person, `account.manage`). Removed with the account (`AccountErasureRepository.deleteDependents`).
- `managed`: a client held by a workspace (`workspace_id` not null, no `owner_user_id`); `claimed_by_user_id` once the client
  claims it with an account (AC06), `archived_at` when archived. The custodian token's `sub` is its id. Written by the
  managed-client routes (AC06, "Managed clients" below); a claim turns the row into `self` (same id), so
  `claimed_by_user_id` stays unused.
- Ids and times only: names and identifiers stay in filing-service's sealed details. Other services never read this table:
  they get the taxpayer as the token's `sub` (a custodian token's `ws` is the workspace in custody, checked at the exchange).

## Custodian token exchange (AC05)

Code: `config/TokenExchange.kt` (`ExchangeTarget.Custody`, `DelegationExchangeProvider.signCustodian`) ->
`CustodianTokenService` -> `CustodyRepository` (interface; `JdbcTaxpayerRepository` wired in `DelegationConfig`, AC01), model
`Custody.kt` (`CustodianTerms`, `CustodianOutcome`, `CustodianScopes`). Tests: `CustodianExchangeTest` (flag on, custody
from a test bean), `DelegationTest` (flag off). Flag `identity.custodian_exchange` (default off).

- **Request**: the PV10 exchange at `/oauth2/token` (`taxfiller-bff` only) with `taxpayer_id` (a managed taxpayer) instead of
  `delegation_id` (both: `invalid_request`), optional `workspace_id` (default the caller's own workspace) and `scope` (a subset
  of `CustodianScopes.ALL`: the grant scopes whose permission the catalogue's custodian bundle holds). Flag off: 400
  `invalid_request` `taxpayer_id`, nothing recorded.
- **Decision**: the would-be token (`sub` the taxpayer, `act.sub` the caller, `tier` the caller's tier read from the database,
  `ws` the asked workspace only when it is the caller's own, owner role in `workspace_member`; any other is dropped) is decided
  by the shared function for `workspace.read` on the taxpayer's client record (`type` client, `owner` the taxpayer,
  `workspace` from custody), and recorded (`audit.decision.v1`, resource id = the taxpayer). Hence: no custody, or a workspace
  the caller does not own, `not_found`; custody in another workspace `workspace_mismatch`; the personal tier (also with a
  workspace kept from before) `tier_required`; then scopes outside the custodian set `permission_missing`. The caller as
  their own taxpayer is `not_found`. A lost record refuses (`temporarily_unavailable`).
- **Token**: `sub` taxpayer, `act` `{sub, tier}`, `ws` (no `ws_roles`), `scope` (list), `azp`, `amr` (the caller's), `roles` [];
  no `delegation_id`, `tax_years`, `countries` or `grant_exp` (a custodian has no grant: `Subjects.of` gives no `Grant`, so
  the decision takes the custodian relationship). 5 minutes, no refresh token, nothing stored. Services deciding on it keep
  `ws` only through `Subjects.ofVerified` (libs/security).
- **Custody**: who holds a managed taxpayer is `CustodyRepository.workspaceOf`, read from the `taxpayer` table (AC01): a
  `managed` taxpayer not archived and not claimed is held by its `workspace_id`; managed taxpayers come from
  `POST /v1/workspaces/{id}/clients` (AC06); a claimed one is `self` and no longer in custody. Firm workspaces are not offered yet: only the caller's own (solo) workspace counts (firm custody with
  AC10/AC11).

## Managed clients (AC06)

A workspace member creates a client who has no account (a `managed` taxpayer in the workspace's custody, AC05), works on the
client's return with the custodian token, and can mail the client a link to **claim** the data with an own account. Flag
`accountant.workspace_clients` (identity reads it from `IDENTITY_FLAGS_ENABLED`; off: every route below is 404 `not_found`).
Code: `controller/ManagedClientController`, `controller/ClientClaimController`, `service/ManagedClientAccess` (decision),
`service/ManagedClientService`, `service/ClientClaimService`, `repository/ManagedClientRepository`,
`repository/ClientClaimRepository`, `event/TaxpayerEventRecorder` (stream `TAXPAYERS`), `config/ManagedClientConfig`,
`NotifyClientClaimNotifier` (template `client_claim_invitation`). Settings `taxfiller.identity.managed-clients.*`
(`claim-days` 7, `claim-path` `/claim`, `grant-past-years` 5). Tests: `ManagedClientTest`, `ManagedClientOffTest`.

- **Who**: a member of the solo workspace in `workspace_member`, in person (an exchanged token: 404). `owner` and `preparer`
  create, archive and invite; `viewer` lists only (403 `permission_missing`). The decision is the shared function's
  `workspace` relationship (`workspace.read`, `client.create`, `client.archive`, `client.invite`, condition
  `tierAccountant`: 403 `tier_required`), recorded like every decision; a non-member, a firm workspace or a malformed id is
  404 `workspace_not_found`, a client of another workspace 404 `client_not_found`. Firm workspaces get clients later.
- **Stored**: the label and contact address in `managed_client`, AES-GCM with the service's `SecretCipher`, the address also as
  SHA-256 (`EmailHashes`) for the claim; the `taxpayer` row stays ids only. The list never returns the address. Creating a
  client takes **no slot**: billing counts slots per case (AC08) from filing's `case.created` with `workspaceId`.
- **Archive**: `taxpayer.archived_at`; an archived client is not in custody (no custodian token) until unarchived. A claimed
  client cannot be archived or invited (409 `client_claimed`).
- **Claim** (`POST /v1/client-claims/accept`, public, CSRF-exempt): `invite` stores the address and mails a single-use code
  (SHA-256 stored, 7 days, a new invite cancels the open one). The person posts the code, the same address (hash compared),
  a password and `acceptTerms: true`. In one transaction: a new `app_user` **with the managed taxpayer's id**, verified
  (the code proves the mailbox), consents recorded; the `taxpayer` row becomes `self` (`owner_user_id = id`, no workspace);
  the contact address is erased from `managed_client` (the label stays for the workspace's list, status `claimed`); the
  claim is used; unless the client was archived, the **workspace owner gets a grant** (all delegable scopes, the current and
  five past years, the configured countries, the longest grant period) that the client can revoke like any grant. Events:
  `user.registered`, `user.verified`, `identity.grant.created.v1`, `identity.taxpayer.claimed.v1`. Refusals: unknown, used,
  replaced or expired code or another address 404 `claim_not_found`; an account with the address 409 `account_exists`.
- **Why the new account takes the taxpayer's id** (not "records move to a new account id", not "a separate account plus a
  link"): AC01's rule is `self` taxpayer id == account id, and filing's cases, document-service's documents and AC09's
  per-taxpayer data keys are all keyed by the taxpayer id. Reusing the id makes the claim a row change in identity only:
  nothing in another service moves or is re-keyed ("data moved unchanged"), and the workspace keeps working through the
  ordinary grant (PV10) instead of custody. Adopting a managed taxpayer into an **existing** account is not supported
  (409): it would need a second taxpayer per account (token taxpayer switch) or re-keying, both open owner decisions.
- **Owner erasure** (A-AC-03d): `DELETE /v1/users/me` is refused with 409 `workspace_holds_clients` while the owner's
  solo workspace holds managed taxpayers that were never claimed (archived ones included), so no client's data is orphaned
  silently. Claimed clients are their own accounts; their `managed_client` rows go with the workspace. Transfer to
  another workspace, or deleting managed clients, is not built (owner decision). A downgrade to personal is not blocked:
  the clients stay, the custodian exchange then refuses with `tier_required`.

## Client approval links (AC07)

A managed client (no account) approves the return their accountant prepared through a one-time link and an e-mailed code.
Flag `accountant.client_approval_link` together with `accountant.workspace_clients` (off: 404 `not_found`). Code:
`controller/ApprovalLinkController`, `service/ApprovalLinkService` (issue, list), `service/ApprovalLinkVerificationService`
(open, code, verify), `repository/ApprovalLinkRepository` (table `approval_link`, V23), `model/ApprovalLinks`
(token and code helpers), `config/ApprovalLinkConfig` (`JwtApprovalTokenIssuer`), `ApprovalLinkNotifier` (templates
`client_approval_request`, `approval_code`). Settings `taxfiller.identity.approval-links.*` (`days` 7, `path` `/approve`,
`code-minutes` 10, `code-interval` 60 s, `max-codes` 5, `max-failures` 5, `token-minutes` 15, `audience`
`taxfiller-approval-link`). Tests: `ApprovalLinkTest`, `ApprovalLinkOffTest`.

- **Why identity**: it holds the client's encrypted address, mints tokens and `amr`, and has the AC06 claim precedent. The
  link token is mailed straight from here and never returned to the accountant (a public client could otherwise approve
  for the client).
- **Issue** (`POST /v1/workspaces/{id}/clients/{taxpayerId}/approval-links`, `client.invite` as for the claim invite): the
  body is the binding (`caseId`, `caseVersion`, `preparationId`), read by the BFF from filing with the custodian token.
  Refused for an archived (409 `client_archived`) or claimed client (409 `client_claimed`: they approve in person) or one
  without an address (409 `client_contact_missing`). The token is `base64url(link id ‖ 32 random bytes)` (64 characters);
  only its SHA-256 is stored, and the lookup is by id plus a constant-time hash compare. An open link of the same case is
  revoked. `GET` lists the links' state (never the token or the address), `workspace.read`.
- **Page steps** (public, CSRF-exempt, the token in the body): `open` changes nothing (a mail scanner spends nothing);
  `code` mails a 6-digit code (stored hashed, 10 minutes, one a minute, five per link, 429 otherwise); `verify` compares in
  constant time. A wrong code returns `attemptsLeft`, and the fifth wrong one locks the link (`locked`, 410). The counts
  commit because the service returns outcomes instead of throwing. The right code turns the link `used` in one statement
  (`where status = 'open'`, so exactly one of racing requests wins; a replay is 410 `approval_link_gone`) and returns the
  **approval token**.
- **Approval token**: an RS256 JWT with the identity keys, audience only `taxfiller-approval-link` (every service's bearer
  check wants `taxfiller-api`; identity's own resource server refuses this audience through `ApprovalAudienceRefused`),
  `sub` the managed taxpayer, `act.sub` `link:<id>`, `amr` `[link, otp]`, `apl` `{id, case, ver, prep, ws}`, 15 minutes and
  never past the link's end. Only filing-service accepts it (`/v1/approval-link/*`).
- Not built: revoking links when the case changes (filing refuses a stale binding with 410 instead), the PDF on the page.

## Firm tenancy (AX04)

Code: `FirmController`, `MyFirmsController`, `MemberController`, `FirmInvitationController`, `AbsenceController`,
`RecordKindController` ->
`FirmService`, `MemberService`, `FirmInvitationService`, `FirmJoinService`, `AbsenceService` -> `FirmRepository`,
`ActiveFirmRepository`, `MembershipRepository`, `FirmInvitationRepository`, `AbsenceRepository` (V10); mapper `FirmMapper`;
events `OutboxFirmEventRecorder`; wiring `config/FirmConfig.kt`. Tests: `FirmTest`, `FirmInvitationTest`, `FirmDelegationTest`
(`FirmTestBase`). Settings `taxfiller.identity.firms.*` (`invitation-days` 7, `accept-path`).

- **Create** `POST /v1/firms` (`firm.create`, in person; `FirmCreationService`): ACCOUNTANT role (403 `permission_missing`), a
  second factor enrolled (403 `second_factor_required`) and `acceptances` of both accountant documents (V46, "Accountant
  terms and data processing addendum"). The caller becomes the `partner` and the firm their active firm. Events `firm.created`, `member.joined`.
- **Active firm** `GET /v1/users/me/firms`, `POST /v1/users/me/active-firm {firmId}` (`account.manage`): only a firm with an active
  membership (404 `firm_not_found`). `AccessTokenClaims` puts `ws` (firm id) and `ws_roles` (role keys) into every access token
  while that membership is active, so a switch or a deactivation shows at the next refresh. The list and the switch also
  take the firms whose portal contact the person is (below).
- **Portal contacts** (clients of a firm, not members). `POST /v1/contact-invites {portalAccessId, email}` (`client.write` on
  the active firm; practice-service calls it with the member's token) stores code and address as SHA-256, ends earlier open
  invitations to the same access and mails `portal_invitation` (`link` to `<web app>/portal/invitations/accept?code=...`, 7
  days). `POST /v1/contact-invites/accept {code}` (`firm.join`, in person, verified and matching address; otherwise 404
  `invitation_not_found`, all alike; anyone who is or was a member of the firm 409 `already_member`) writes
  `identity.firm.contact_joined.v1`. practice-service activates the access and answers with
  `practice.portal.access_changed.v1`, kept in `portal_contact` (durable `identity-practice-portal-access-changed`, switch
  `taxfiller.identity.firms.consumer-enabled`; an older event never overwrites a newer one; removed or deleted also cancels
  open invitations). **The claim**: `ws` with `ws_roles: ["contact"]` only when the active firm has an active access linked
  to the account, _and_ an invitation to that access which this account accepted, _and_ no membership of the person there,
  active or ended. `FirmService.activeWorkspace` answers a member's roles or only `contact`, never both. Removing the access
  or deactivating the contact takes the claim away at the next refresh; until then every service refuses by its own
  `portal_access` projection. Which client groups and entities a contact sees is never in the token.
- **Firm-wide calls** use `@Requires(..., resource = ACTIVE_FIRM)`: decided on the token's `ws` with its `ws_roles` (no `ws`: 404).
  `MembershipFirmFacts` (the `FirmFacts` bean, also given to identity's own `PermissionGuard`) puts the caller into
  `inactiveMembers` unless they have an active membership of that firm, so a deactivated member's still valid token gets 403
  `member_inactive` at once. Records answer in the record envelope of practice.yaml (`member`, `invite`, `absence`; `actions`
  computed from the caller's firm roles; lists are one page, at most 500, `nextCursor` null).
- **Settings** `GET|PATCH /v1/firms/current` (`firm.read`, `firm.manage` partner only): `If-Match` version, stale 409 `record_changed`.
- **Members** `GET /v1/members[/{id}]` (`firm.read`; another firm's member 404 `member_not_found`), `PATCH` roles and team and
  `POST .../transitions` `inactive|active` (`firm.members.manage`). The last active partner keeps the role and stays (409
  `last_partner`). Deactivating revokes every session of the person (`UserSessions.revokeAll`), clears their active firm if it was
  this one, and writes `member.deactivated {firmId, memberId, userId, handoverTo, actorId}`; reactivating writes `member.joined`.
- **Invitations** `POST|GET /v1/invites`, `DELETE /v1/invites/{id}` (`firm.members.manage`): code and address as SHA-256 only,
  7 days, mail `firm_invitation` (`link` to `<web app>/firm/invitations/accept?code=...`, `date`) filed under the inviter's id.
  `POST /v1/invites/accept {code}` (`firm.join`, in person): the account's address must be the invited one, else 404
  `invitation_not_found` like any unusable code; creates or reactivates the membership (an active member: 409 `already_member`).
- **Absences** `GET|POST /v1/absences`, `DELETE /v1/absences/{id}` (`firm.read`; the service allows one's own, or anyone's with
  `firm.members.manage`, else 403 `permission_missing`). Dates and membership ids only; `member.absence_set`
  on create, `member.absence_removed` on delete (AF05). An absence is never edited: a change is a removal and a new one.
- **Record kinds (AF52)** `GET /v1/record-kinds` (`RecordKindController` -> `RecordKindService`, `firm.read`, any member of
  the active firm; no `ws`: 404; no flag: it is code) serves `member`, `invite` and `absence` in the libs/records shape
  (`RecordKindsPage`) from `model/FirmRecordKinds.kt`: each kind's `machine` (the partner's moves: `deactivate` with
  `handoverTo`, `reactivate`, `cancel`) and its `automatic` machine (the service's own moves: a member `rejoin`s on
  `invitation.accepted` and `end`s on `user.deleted`; an invite is `accept`ed, `expire`s on `invitation.expires_at`, read
  and never written, and is `withdraw`n on `user.deleted`, from `open` or `expired`). The code asks them before every
  status write (`MemberService.transition` and `endForDeletedAccount`, `FirmJoinService`, `FirmInvitationService.cancel`,
  `MembershipErasureService`), and `FirmMapper` takes statuses, tones and the member's moves from them. Cancelling an
  invite that is not `open` (accepted, cancelled or expired) changes nothing and still answers 204. An absence is `set`
  until it is removed (a delete). Test `RecordKindsTest` (every pair of statuses through the machines against the served
  moves, every status reachable, automatic moves refused to members, an expired invite stays expired).
- **Second factor**: `MfaPolicy` makes every account with an active membership pass (or first enrol) the second factor at sign-in,
  as staff do.
- **Firm grants**: `POST /v1/delegations/invitations/accept {code, forFirm: true}` (`DelegationAcceptanceService`) gives the grant to
  the caller's active firm (`grantee_kind` `firm`, `firm_id`; `accountant_user_id` the accepting member) when they are an active
  partner or accountant there (else 403 `permission_missing`). `FirmGrantPolicy`: at the token exchange any member of that firm
  is a holder; an active partner, accountant or assistant may use it (`act.sub` = that member), a deactivated member is refused as
  under a revoked grant (`grant_expired`), other roles `permission_missing`; no ACCOUNTANT platform role is needed for a firm grant.
  `GET /v1/delegations` `held` includes the grants of the caller's active firm; an active partner of the firm may end a firm grant.
- Events: `identity.firm.created.v1`, `identity.member.joined.v1`, `identity.member.changed.v1` (a change of roles by
  `PATCH /v1/members/{id}`, the roles after it; not for a team change alone), `identity.member.deactivated.v1`,
  `identity.member.absence_set.v1` (membership ids and, since AF05, the two members' account ids `userId` and
  `coverUserId`) and `identity.member.absence_removed.v1` (AF05) through the outbox, stream `MEMBERS` (`libs/messaging`
  `FirmEvents`); ids, role keys, dates.

## Self sign-up from a firm's public page (AF56, flag `portal.self_signup`, off)

Design: [individual journey](../../docs/superpowers/specs/2026-12-21-individual-journey-design.md), section "identity-service".

- `POST /v1/users` takes `origin {kind: firm_page, firmId, pageVersion, slug?}`, `displayName` and `newsConsent` as raw
  JSON (`SelfSignupMapper`): off, they are ignored as unknown fields are; on, a malformed one is 400 `invalid_origin`.
  The answer is the same 202 in every case. New or unverified address: the origin waits in `signup_origin` (V29; one
  waiting row per account, replaced by a new sign-up; name sealed with the `SecretCipher`, re-sealed by the key rotation
  job). Verified address: no account change, the `firm_join_existing` mail (link `/firms/by-id/<firmId>/join`, never
  the caller's slug, which identity cannot check; one a minute, five a day). An origin naming an unknown firm is dropped. With the flag on, sign-ups are limited per typed address and
  per client address (`SignupRateLimiter`, `taxfiller.identity.signup-limits`, hashes in `rate_limit_hit`); over a
  limit nothing is made or sent and the answer is the same.
- `POST /v1/users/verify` turns the waiting origin into `identity.firm.self_signup_verified.v1` (ids only, outbox, same
  transaction). `POST /v1/firm-self-joins` (`firm.join`, verified address, 409 `already_member` for a present or former
  member) does the same at once for a signed-in person; a contact of the firm, or a join for the firm in the last day
  not taken up, changes nothing.
- `GET /v1/internal/self-signups/{signupId}` (`@ServiceCall` scope `signups:read`, practice-service only): name, verified
  address and news tick, `no-store`; 404 unknown or not verified, 410 `gone` once taken up or 72 hours after the
  verification (`taxfiller.identity.self-signup.read-window`); `SelfSignupSweepJob` (hourly) then drops the sealed name
  and the news tick of a sign-up nobody took up. Consents to the firm's news
  are recorded by practice-service, never here.
- `practice.portal.access_changed.v1` with `origin: self_signup` and `status: active` marks the account's verified
  origins for that firm joined and names the access; such an access then counts as an accepted invitation for the
  contact claim (`PortalContactRepository.LIVE`).

## Contact points for notification-service

`GET /v1/internal/accounts/{id}/contact-points` -> `{email}` (`ContactPointController` -> `ContactPointService` ->
`ContactPointRepository`): the verified address of one account, for sending a notice. Tests: `ContactPointsTest`.

- **Who**: only a client-credentials token (`sub` = `azp`; no `act`, roles, session, grant or firm) for identity-service
  (`aud`) with the scope `contact-points:read`, which only `taxfiller-notification-service` is registered for. `@ServiceCall`
  (P06, libs/web) refuses everyone else first, staff and firm partners included: 403 `service_token_required` (a person),
  `service_audience_mismatch` or `service_scope_required` (another machine token), logged with the client id and code only;
  `ContactPointService` checks the scope again. It stays `@NoPermission` (no catalogue check before the handler), but the
  service decides `account.contact.read` (service set `notification-service`) on the account and records it (O02).
- **Audit (O02)**: every answer is one decision record (`subject` `taxfiller-notification-service`, relationship `service`,
  resource `account`, `owner` = the account), so the person sees it in "who saw my data". A record that cannot be written
  refuses the call with 503 `audit_unavailable` (fail closed, as AC07); the notice waits for the consumer's next delivery.
  Tests: `DataAccessAuditTest`.
- **What**: `email` is null for an unverified, locked (by an admin), deleted or unknown account, always the same answer. A lock
  after failed sign-ins (`locked_until`) does not count: else anyone could silence an account's notices. `phone` is the
  verified number (AF21, `VerifiedPhones`), null when there is none, it is unverified, or `identity.phone_number` is off.
- No list, search or bulk form: do not add one. The gateway does not route `/v1/internal` (`scripts/kong-config.test.mjs`).

## Phone number (AF21)

Behind the flag `identity.phone_number` (default off, `IDENTITY_FLAGS_ENABLED`; off: every route below is 404 `not_found` and the
contact-point lookup gives no number). `PhoneNumberController` -> `PhoneNumberService` -> `PhoneNumberRepository` (`account_phone`)
and `PhoneVerificationRepository` (`phone_verification`), V26. Owner in person, `account.manage` on SELF (as the e-mail change; a
delegated token is 403 `owner_in_person_required`), `Cache-Control: no-store`.

- `GET /v1/users/me/phone` -> `{number, verified, verifiedAt, codeExpiresAt}`; `PUT /v1/users/me/phone {number}` (needs a recent
  sign-in, `RecentSignIn.require`, 403 `reauthentication_required`) -> 202 `{status: code_sent, expiresAt, resendAfter}`;
  `POST /v1/users/me/phone/code` (resend; 409 `no_pending_phone`); `POST /v1/users/me/phone/confirm {code}`; `DELETE
/v1/users/me/phone` (204, any time, no recent sign-in; ends an open code).
- **Number**: E.164 only (`+`, 7 to 15 digits, first not 0; spaces, dashes or a national form are 400 `invalid_phone`); 400
  `same_phone` for the verified number the account already has. Setting a number (also the same one again) stores it
  unverified: a change un-verifies at once. Stored sealed with the MFA `SecretCipher` (`kid:` prefix, re-sealed by the key
  rotation job, `SealedColumnSpecs.ACCOUNT_PHONE`). Never logged (log lines carry the account id only).
- **Code**: 6 digits (`SecureRandom`), 10 minutes, single use, 5 attempts (counted before the comparison, kept when the answer is
  an error; the fifth wrong one ends the code with 429 `too_many_attempts`), compared in constant time. Only
  HMAC-SHA256(`code:<row id>:<code>`) is stored. A newer code, a change or removal of the number ends the open one. Wrong,
  malformed, expired, used, replaced or another account's code: 400 `invalid_code`.
- **Throttles**: per account one code a minute and 5 a day (429 `too_many_requests`); per number 5 a day by any account, counted
  by HMAC-SHA256(`number:<E.164>`) (past it nothing is texted and the answer is the same, so it does not tell who else uses the
  number). The HMAC key is derived from the MFA key material (`HmacPhoneHasher.derivedFrom`, no new secret); a key rotation
  ends open codes and restarts the counts. Rows are purged two days after they were made.
- **Texting the code**: `PhoneCodeNotifier` -> `NotifyPhoneCodeNotifier` publishes `notify.sms.requested` (stream NOTIFY, after the
  commit, no outbox: a lost code is asked for again) with template `verify_phone`, param `code`, the number and the account id,
  reason `phone.verification`; notification-service texts it by SMS (its flag `notifications.sms`). The text has the code and
  nothing personal. The payload class `TextRequested` lives here (libs/messaging has no text command yet).
- **Lookup**: `GET /v1/internal/accounts/{id}/contact-points` now answers `{email, phone}`; `phone` only a verified number of an
  active account, same authorization and decision record as the address.
- **Erasure and export**: both tables are in `DEPENDENT_TABLES` (and cascade); `GET /v1/users/me/export` has `phone {number,
verifiedAt}` (null without one).
- Tests: `PhoneNumberTest` (flag on: verify, wrong, malformed, expired, attempts, single use, resend throttle, per-number limit,
  another account, change un-verifies, remove, recent sign-in, no number in logs, export), `PhoneNumberFlagOffTest` (404, no
  number in the lookup), `ContactPointsTest`.
- BFF routes and the app screen (number with code entry) are built (AF21 slice 2: BFF `/api/v1/account/phone*`, app `/account/phone`).
- Next slice (not built): the vendor adapter, a real-phone test, a browser spec (Playwright).

## Staff on one account (O02)

The staff routes that name one account (`/admin/users/{id}/...`, `/admin/accountants/{userId}/...`,
`/users/{id}/erasure`) declare `@Requires(..., resource = "account")`: `AccountOwnerLoader` (wired with the invitation
loader in `IdentityRecordLoader`) makes the path id the record and its owner, without reading anything, so the decision
record names whose account a staff member read or changed and the person sees it. A path value that is not an id is 404
`user_not_found`; an unknown id is still the service's own answer. The email search and the accountant queue stay
platform records (no person is known before the lookup; follow-up). Tests: `DataAccessAuditTest`, `AdminApiTest`.

## Break-glass (PV13)

- `POST /admin/break-glass` (`breakglass.request`, SUPPORT): ticket (opaque reference, at most 64 of `A-Za-z0-9._#-`),
  reason code (`user_request`, `incident`, `data_correction`, `legal_request`) and the user's id. Never on oneself
  (400 `self_target_not_allowed`) or a staff account (403 `staff_target_not_allowed`). No free text is stored.
- `GET /admin/break-glass`, `POST /admin/break-glass/{id}/approve|reject` (`breakglass.approve`, ADMIN): the approver is
  never the requester (403 `second_admin_required`); a request lapses after 24 h (409 `break_glass_lapsed`).
- `POST /admin/break-glass/{id}/token` (`breakglass.request`): only the requester (else 404), once, within 4 h of the
  approval. The token: `sub` = the support member, roles `[SUPPORT]`, no scopes, the caller's `amr`, `azp`
  `taxfiller-admin`, 30 minutes, claim `bg` `{id, ticket, sub}`. The decision function (`breakGlass` condition) lets it
  read (`case.read`, `document.read`) only records whose owner is `bg.sub`; everything else is refused.
- The user is mailed `break_glass_opened` (date and a link to `/data-access`) through the identity outbox, in the transaction that opens the session (OP21). Every call and every read
  with the token is a decision record (`audit.decision.v1`), so the user's access history lists the reads.
- `GET /admin/break-glass/mine` (`breakglass.request`, PV13b): the caller's own requests, newest first, at most 50.
- `POST /admin/break-glass/{id}/end` (`breakglass.request`, PV13b): the requester ends an opened session early; status
  `ended`, `endedAt` set (V17). 404 for anyone else, 409 `break_glass_not_open` when not open or already expired. The
  JWT itself is not revocable: it lives only in the BFF, which drops it on end (apps/bff `services/breakGlass.ts`).
- Table `break_glass_session` (V9, V17 adds `ended`); times from `taxfiller.identity.break-glass.*`; tests in `BreakGlassTest`.

## Account events: the outbox (D17)

`user.registered` (account created), `user.verified` (first successful use of the email link) and `user.login_failed` go through
the same transactional outbox as `user.deleted` (`UserEventRecorder` → `outbox_event` → `OutboxRelay`, subjects and payload classes
in `libs/messaging`: `IdentityEvents`, `UserEvent`, `LoginFailed`). Subjects and `UserEvent` payloads are unchanged, so
admin-service's durable consumers keep working; only the delivery changed: the row is written in the transaction of the change
(a rolled-back registration announces nothing) and is relayed at least once, with the row id as `Nats-Msg-Id`. Contract:
`contracts/events/usage.md`, `contracts/asyncapi/events.yaml`.

- `user.login_failed {eventId, occurredAt, userId, reason}`: `userId` is null when the typed address matched no account; `reason` is
  `bad_credentials` (wrong password or unknown address, not told apart), `unverified`, `locked` (account locked or second-factor checks
  locked) or `mfa_failed` (wrong code at the second step). Never the typed address or password. Written by `LoginAttemptListener`
  (password step) and `SecondFactorService.verify` (second step); a failure to write it is logged and never fails the sign-in.
  Name: the design documents say `login.failed`; the subject is `user.login_failed` because the IDENTITY stream only takes `user.>`
  and a deployed stream is not changed by the publisher (`ensureStream` leaves an existing stream alone).
- The previous after-commit publisher (`UsageEventPublisher`) is gone. A failed publish no longer loses the event: the relay retries.

## Account deletion and erasure (M14)

- `DELETE /v1/users/me {password}`: the owner in person only, `@Requires("account.delete")` (a delegated token gets 403
  `owner_in_person_required`, PV07; formerly `delegated_token_refused`); the current password is typed again because access tokens carry no
  `auth_time`. Wrong passwords count like failed sign-ins (five lock it for 15 minutes, 429).
  Answers 202 `{status: "erasure_started", deletedAt}`; 409 `already_deleted` on a repeat. An account with a password that
  leaves it out gets 400 `validation_failed`.
- **An account without a password** (made through Google) proves the person with a fresh sign-in of its linked Google account
  (`AccountReauthenticationService`, `ReauthenticationRepository`, table `account_reauthentication`, V14):
  `POST /v1/users/me/reauthentication` (`account.delete`, owner in person) answers `{url, expiresAt}` for
  `/login/google/confirm?ticket=...` (32 random bytes, SHA-256 stored, single use, 10 minutes, bound to the token's `sid`; a new
  start replaces an open one; 409 `password_set`, `not_linked`, `session_required`; 404 while Google is off). The page
  (`GoogleReauthController`, no identity session needed) uses the ticket with a CSRF form post, then `oauth2Login` with
  `purpose=confirm` and `prompt=select_account`; the callback records the proof only when Google's `sub` is the one linked to
  that account (else `google_other_account`) and `email_verified` is true, puts the browser's own identity sign-in back unchanged
  (it signs nobody in) and redirects to `<web>/account/security?deletion=reauthenticated|<reason>`. `DELETE /v1/users/me` without
  a password then takes the proof once, from the same `sid`, within `taxfiller.identity.google.reauth-minutes` (5); otherwise 403
  `reauthentication_required`. **Why Google and not an e-mail link:** it fits the existing synchronous deletion (one call with
  proof, 202) and the link flow's ticket-plus-round-trip pattern; it proves the very sign-in method the account has; an e-mail
  link would make deletion asynchronous, needs a new notification-service template, and proves only the mailbox, which is
  already what the password reset (the other way for such an account) rests on. Tests: `AccountReauthenticationTest`.
- **From the phone app** (this step and the Google link, `POST /v1/users/me/sign-in-methods/google`): the start takes an optional
  `AppReturn` body `{returnTo, state}`. `AppReturnPolicy` (`RegisteredAppReturnPolicy`) accepts `returnTo` only when it is exactly
  one of the redirect URIs registered for the public client `taxfiller-mobile` and not http/https (today
  `taxfiller://auth/callback`), and a state of `[A-Za-z0-9_-]{22,128}`; anything else is 400 `invalid_return_to` before a ticket
  is made. The page address then carries `return_to` and `state`; the page checks them again (a changed value is a 400 page and
  uses nothing up), carries them in hidden form fields, and the form post keeps the target in the server-side session
  (`GoogleLoginSession`, attribute `taxfiller.external.return`, dropped by every other start). Every way back of that step (the
  callback, a failure at Google, a refusal at the start, the page's "cancel") then goes to `<returnTo>?deletion=<value>&state=<state>`
  (`?google=` for a link) instead of the web app, which ends the app's system-browser session (expo-web-browser auth session).
  The way back carries the result code and the state only, never a token or Google's subject; the state is never logged
  (`AppReturn.toString`). Tests: `GoogleAppReturnTest`.
- Refused with 409 `workspace_holds_clients` while the account's own workspace holds unclaimed managed clients (AC06,
  "Managed clients").
- The erasure steps below live in `AccountErasureService`, shared with the inactivity purge (V17, section "Inactivity
  purge"); `AccountDeletionService` only proves the person first.
- Firms (AX04, `MembershipErasureService`): refused with 409 `last_partner` while the account is the last active partner of a
  firm with other active members (the sole member of a firm may leave it, the firm then has no active member). Otherwise every
  active membership ends through `MemberService`'s deactivation path (`identity.member.deactivated.v1`, actor = the person, no
  handover); their absences are removed and absences they cover set again without cover (`absence_removed` + `absence_set`);
  open firm invitations to their address are cancelled. Tests: `AccountDeletionFirmTest`, `MembershipErasureServiceTest`.
- One transaction: `app_user` becomes a tombstone (status `deleted`, `deleted_at`, email
  `deleted:<id>`, unusable password hash); one-time links, consents, TOTP secret, recovery codes and
  roles are deleted; `user.deleted {eventId, occurredAt, userId}` goes to the outbox (`outbox_event`,
  `libs/messaging` `JdbcOutboxStore` + `OutboxRelay`, every 2 s). Then all sessions (refresh tokens)
  are revoked. Already issued access tokens live out their 10 minutes. No hash of the address is kept:
  the address can be registered again at once.
- Confirmations: durable `identity-erasure-completed` reads `user.erasure_completed {userId, service}`
  into `user_erasure(user_id, service, confirmed_at)`, once per service, only for deleted accounts and
  for services in `taxfiller.identity.erasure.expected-services` (`ERASURE_EXPECTED_SERVICES`; default filing-, submission-,
  document-, notification-, admin- and billing-service). admin-service confirms since OP08 for support requests and replies;
  billing-service since V42, and only when no refund is owed to the person any more: until then the erasure stays incomplete
  on purpose.
- `GET /v1/users/{id}/erasure` (SUPPORT, ADMIN; audited) lists each expected service with its
  confirmation time and `complete`.
- Tests switch the relay and the consumer off (`src/test/resources/application.properties`).

## Inactivity purge (V17)

Art. 5(1)(e) GDPR (storage limitation; legal review PN12, DPIA G5/G7). Behind the flag `privacy.inactivity_purge` (default
**off**: nothing is warned or deleted until the owner has chosen the period and the privacy notice states it). Code:
`InactiveAccountPurgeService` (wired in `config/InactivityPurgeConfig`, with `InactiveAccountPurgeJob`),
`InactiveAccountRepository`, `AccountErasureService` (the erasure steps of "Delete my account", now shared),
`NotifyInactivityNotifier`, `PurgeAuditMapper`, model `InactivityPurge.kt`, migration V28. Tests: `InactiveAccountPurgeTest`
(own clock per run, in the year 2000, so the shared schema's other accounts are never touched),
`unit/InactivityPurgeSettingsTest`.

- **Settings** `taxfiller.identity.inactive-account.*`: `period-days` (`IDENTITY_INACTIVE_ACCOUNT_PERIOD_DAYS`) and
  `warning-days` (`IDENTITY_INACTIVE_ACCOUNT_WARNING_DAYS`) are **proposals for the owner: [730] and [30]**; `batch-size`
  100, `interval` PT6H, `enabled` (the timer; tests false). The start fails when the warning is not shorter than the period.
- **Activity**: the latest of `app_user.inactivity_since` (creation; accounts older than V28 got the migration time, so
  nobody is counted inactive from before the rule existed), `last_sign_in_at` (every completed sign-in, `SignInService`)
  and the last refresh of any session (`authorization_session.last_seen_at`).
- **Never purged** (filtered in SQL, so they never fill a batch; counted in the gauge `taxfiller.identity.inactivity.held`,
  tag `reason`): staff roles (`staff`), active firm members (`firm_member`), owners of a workspace with unclaimed managed
  clients (`workspace_clients`), accounts without a verified address (`unverified`: nobody can be warned; V49 below) and accounts
  staff locked (`locked`). **Filed returns**: today nothing retains them (legal review PN11: the whole case goes on
  deletion; the duty to keep the documents is the taxpayer's, ДОПК чл. 38), so they hold no account back; the e-mail
  tells the person to download first. If the owner chooses a minimal record (to-do V21), filing-service must keep it on
  `user.deleted` or a hold must be added here [verify].
- **Run** (every replica; claims and row locks keep them apart): (1) warnings of accounts used since `warned_at`, or no
  longer purgeable, are deleted (a sign-in cancels); (2) up to `batch-size` accounts unused for `period - warning` are
  warned: the `inactivity_warning` row and the `account_inactivity_warning` e-mail (identity outbox, OP21; `date` the
  first day of deletion, `link` `<web app>/account`, `reason` `account.inactivity_warning`) share a transaction;
  `delete_after` is never before the whole period and never sooner than `warning-days` after the e-mail; (3) up to
  `batch-size` warned accounts whose day has come are locked again (`for update ... skip locked`, all conditions checked
  again) and erased through `AccountErasureService`, the very path of `DELETE /v1/users/me` (tombstone, dependants,
  `user.deleted` so every service erases, memberships, grants, sessions), with one `audit.decision.v1` record in the same
  transaction: subject `identity-service`, relationship `service`, bundle `inactivity_purge`, permission `account.delete`,
  owner the account (so it shows in the person's access history). A refusal of the erasure (409) is a skip; a write that
  fails rolls the account back and the next run tries again.
- **Metrics**: counter `taxfiller.identity.inactivity.purge` (tag `outcome`: warned, cancelled, deleted, skipped, failed)
  and the held gauge. Logs carry counts and account ids only.

## Accounts never confirmed (V49)

An account whose address was never confirmed may be somebody else's address (review L2-14; Art. 5(1)(e) GDPR). Behind the flag
`privacy.unconfirmed_purge` (default **off**) it is deleted `unconfirmed-account.period-days` after it was made
(`IDENTITY_UNCONFIRMED_ACCOUNT_PERIOD_DAYS`, **proposal for the owner: [30]**, at least 2); `batch-size` 100, `interval` PT6H,
`enabled` (the timer; tests false). No e-mail: the only address is the unconfirmed one. Code: `UnconfirmedAccountPurgeService`
(wired in `config/UnconfirmedPurgeConfig`, with its job), `UnconfirmedAccountRepository`, `PurgeSteps` (shared with the
inactivity purge: one transaction with `AccountErasureService`, so `user.deleted`, and an `audit.decision.v1` record, bundle
`unconfirmed_account_purge`), `PurgeConditions` (shared SQL safeguards). Tests: `UnconfirmedAccountPurgeTest`.

- **Never deleted** (in SQL, checked again under the lock): a confirmed address or a used confirmation link, any sign-in, session
  or linked Google account, staff roles, locked by staff, any firm membership (also ended), a grant given or held, unclaimed
  clients in the workspace, an open invitation to the address (firm, portal, client claim, delegation).
- **A resend** (or a new sign-up with the address) does not restart the period; it keeps the account while the newest link can be
  used, and an hour more, so a confirmation in the link's last moment is committed first.
- **Races**: `UserService.register` and `resendVerification` lock the account row. The deletion skips a locked row and checks
  after locking. A sign-up that waited for the deletion finds the address free and makes a new account; `markVerified`
  never touches a deleted account.
- **Metric**: counter `taxfiller.identity.unconfirmed.purge` (tag `outcome`: deleted, skipped, failed). Logs carry counts and ids.

## Sessions and refresh tokens (D10, D11)

The authorization store is `PersistentAuthorizationService` (config): Spring Authorization Server's `JdbcOAuth2AuthorizationService`
(standard `oauth2_authorization` schema, V7, text columns and `timestamptz` for PostgreSQL) plus `authorization_session` (creation time,
last seen, device label; one row per signed-in client) and `retired_refresh_token` (SHA-256, authorization, retired and expiry
times). Both extra tables reference the authorization with `on delete cascade`, so ending an authorization ends everything about it.
Sessions therefore survive a restart and are the same on every replica; access tokens already issued live out their 10 minutes.
`revokeAll` (end every session of a person) also writes `browser_session_cutoff` (V15; account id and time, kept on account
deletion on purpose), which makes every identity browser session signed in before then unusable (single sign-on, section
"Web hardening: headers, CORS, cookie"). Registered clients stay in memory (`ClientsConfig`, fixed ids). `save` runs in a transaction. A scheduled job
(`AuthorizationPurgeJob`, `taxfiller.identity.sessions.purge-interval`, 1 h) deletes authorizations whose every token has expired and
rotated tokens past their expiry. Known limits: SAS stores token values in clear (as its standard schema does), so database read
access is session access; two replicas refreshing the same token in the same instant both succeed (the second rotation wins) and
the grace window covers the replay.

- **Rotation and reuse detection (D10).** `reuseRefreshTokens(false)`: every refresh returns a new refresh token. When a token is
  rotated away, a row in `retired_refresh_token` remembers its SHA-256, the authorization (session family) it belonged to and its expiry.
  If a retired token is presented again, `findByToken` finds nothing (so the token endpoint answers `invalid_grant`) and the whole
  authorization is removed: every token of that session, the newest included, stops working and the legitimate holder signs in
  again. Logged once as a warning with the session id (no token, no email). An unknown token only gets `invalid_grant`; nothing is
  revoked. Other sessions of the same user and other users are untouched. Trade-off: a client that retries a refresh whose
  response it lost, long after, presents the old token and loses its session.
  **Grace window** (`taxfiller.identity.refresh-reuse-grace`, default `10s`): a retired token presented within that time of its
  rotation is a refresh race (two browser requests, two BFF replicas), not a theft: it is answered `invalid_grant` but the session
  is kept and the newest token keeps working. After the window the whole session is revoked as above. A thief who replays within
  the window is refused too, but is not detected; the window is the price of tolerating races, so keep it short. The BFF still
  should single-flight its refreshes.
- **Recent sign-in (G17)** (`RecentSignIn` / `RecentSignInService`, column `authorization_session.authenticated_at`, V24).
  Starting a Google link, unlinking Google, starting a second-factor enrolment and replacing the recovery codes need a sign-in
  or re-authentication in the token's own session (`sid`, matched to `sub` in SQL) within `taxfiller.identity.sessions.recent-sign-in`
  (5 minutes), else 403 `reauthentication_required`. The time is identity's, never the client's: `AuthorizationResponseRecorder`
  writes the browser's sign-in time (`BrowserSignIn.signedInAt`, so a code handed out later by single sign-on is not a fresh
  sign-in) when it hands out the code; `POST /v1/users/me/reauthentication/password` (password typed again; wrong ones count
  like failed sign-ins, five lock 15 minutes) and a confirmed Google re-authentication move it on. Unknown (null, sessions from
  before V24) is never recent. `POST /v1/users/me/sessions/sign-out-others` ends every session but the token's own and answers
  the ids that ended (the BFF ends its sessions of them); a token without `sid` is 409 `session_required`, a foreign `sid` ends
  nothing. Tests `RecentSignInTest`, `AccountReauthenticationTest` (G17 case).
- **Changing the password and the e-mail (G17a)** (`AccountChangeController` → `PasswordChangeService`, `EmailChangeService`;
  `EmailChangeRepository`, table `email_change`, V25). Owner in person (`account.manage` on SELF).
  `POST /v1/users/me/password {newPassword}`: no current password; `RecentSignIn.require` (else 403 `reauthentication_required`);
  404, 409 `no_password` (a Google-only account sets one through the reset) and 400 `weak_password` (`UserService.isAcceptablePassword`)
  come first. Then the new Argon2id hash, the failed-login counter cleared, open reset links ended, every other session ended
  (`UserSessions.revokeOthers`, answered as `{ended: [sid]}` for the BFF) and `password_changed` to the account's address.
  `POST /v1/users/me/email-change {email}`: 400 `same_email`, then `RecentSignIn.require`, then 429 `too_many_requests` past 3
  requests an hour per account; always 202 `{status: "verification_sent", expiresAt}` after that. A new request ends the older open
  one. The link (`<publicBaseUrl>/account?emailChange=<token>`, 32 random bytes, only the SHA-256 stored, 24 h) goes to the NEW
  address (`EmailChangeNotifier`, template `email_change_confirm`, params `link` and `date` = last day, Europe/Sofia, reason
  `email_change.requested`) only when no other account has the address and the address was asked for fewer than 3 times in the
  last hour by any account: like registration, the caller cannot tell a taken address from a free one.
  `POST /v1/users/me/email-change/confirm {token}`: the same account signed in (the link alone is not enough; a token of another
  account is 400 `invalid_token` like an unknown, used, replaced or expired one); 409 `session_required` without `sid`, 409
  `email_unavailable` when an account took the address meanwhile (also on the unique index). The address switches (verified),
  open reset links end, every other session ends (`{ended}`), `email_changed_notice` (`SecurityNotifier.emailChanged`, reason
  `email.changed`) goes to the OLD address. The audit trail is the `account.manage` decision record the `@Requires` check
  writes (ids only); logs carry the user id and counts only. Rows are purged two days after they were made and erased with the
  account (`DEPENDENT_TABLES`). Test `AccountChangeTest`.
- **Own sessions (D11)** `GET /v1/users/me/sessions`, `DELETE /v1/users/me/sessions/{id}`, `POST /v1/users/me/sessions/sign-out-everywhere`
  (`OwnSessionController` → `OwnSessionService` → `UserSessions`, the same code as the admin endpoints). Owner in person: a token
  with `act` gets 403 `owner_in_person_required` (as the second-factor endpoints do), and a session id of another account is
  404 `session_not_found`. An entry has `id`, `createdAt`, `lastSeenAt` (each refresh moves it), `device` and, in the owner's own
  list only, `current` (the token's `sid`). `device` is a coarse "Chrome on Windows" label computed from the User-Agent of the
  request that created the authorization (the authorize endpoint, so the browser's, not the BFF's); the raw header and the IP
  address are never stored or returned. The admin list shows the same `device`.

## The phone app: public client (G10)

The phone app signs in directly here (BFF `SKILL.md`, "Phone app: bearer tokens"): client `taxfiller-mobile`
(`ClientsConfig.publicUserClient`), registered with client authentication `none` only, grant types authorization code
and refresh token, scopes `openid profile`, 10-minute access tokens and 12-hour refresh tokens (the same `tokens()` as
the BFF's), no consent screen.

- **PKCE**: required (`requireProofKey`), and Spring Authorization Server accepts only `S256`: `plain`, another method
  or no challenge is refused at the authorize endpoint (no code). The code is redeemed with `client_id` and
  `code_verifier` in the body (Spring's `PublicClientAuthenticationProvider`).
- **Redirect URIs**, compared exactly by Spring (another path, a query, another case or scheme: 400, never redirected to):
  `taxfiller://auth/callback` (the scheme of `apps/client/app.json`) and, only while the issuer is plain http,
  `http://localhost:8082/auth/callback` (the web build in development; e2e and `scripts/smoke-erasure.mjs` sign in through
  it). `ClientsConfig.nativeRedirectUris` drops every `http://` URI of this client behind an https issuer. Universal links
  (`https://` app links) can be added to `taxfiller.identity.clients.mobile.redirect-uris` once the domain serves
  `apple-app-site-association` and `assetlinks.json`.
- **Refresh tokens for a public client** (Spring issues none by default): `TokenGeneratorConfig` builds the generator
  Spring would build (JWT with `AccessTokenClaims`, opaque access tokens, refresh tokens) with
  `PublicClientRefreshTokenGenerator`, which issues 96 random bytes to a client whose only authentication method is
  `none` and which holds the refresh grant; confidential clients go through Spring's generator unchanged. Rotation,
  reuse detection and the grace window are the same as the BFF's ("Sessions and refresh tokens").
- **Naming itself without a secret** (`PublicClientAuthentication.kt`): Spring authenticates a public client only when
  it redeems a code. `PublicClientRequestConverter` (first in the client authentication filter) reads a request with
  `client_id` and no Authorization header and no `client_secret`, when it is a `refresh_token` grant or the revocation
  endpoint; `PublicClientRequestProvider` accepts it only for a client registered with `none` alone (and the refresh
  grant on a refresh). A confidential client's id without its secret, or an unknown id, is 401 `invalid_client`.
  Introspection, client credentials and token exchange stay closed to the public client.
- **Sign-out**: the app revokes its refresh token at `/oauth2/revoke`. `PersistentAuthorizationService.save` removes an
  authorization whose refresh token is invalidated (revocation, a code redeemed twice) instead of storing it, so the
  session leaves the person's list at once and every token of it stops working (access tokens already issued live out
  their 10 minutes at services that do not look it up). A client can revoke only its own tokens (Spring).
- Tests: `NativeClientTest` (sign-in without a secret, PKCE required and S256 only, exact redirect URIs, verifier and
  single use, rotation and reuse, another client cannot use or revoke the app's tokens, revocation ends the session,
  confidential clients still need their secret, https drops http redirect URIs). Re-checked for MB03 (2026-12-18):
  nothing missing on this side.

## Web hardening: headers, CORS, cookie (D19)

- **Headers** on every response of both filter chains (`SecurityHeaders`): `Content-Security-Policy: default-src 'self'; frame-ancestors
'none'; form-action 'self' http://localhost:*` (the `localhost` form-action is for the development redirect), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` with camera, microphone, geolocation,
  payment, usb and interest-cohort all empty, no-store cache headers. `Strict-Transport-Security` (one year, includeSubDomains)
  only when the issuer is https; a plain-http development issuer never sends it.
- **CORS: off, nothing is allowed.** The login pages are top-level navigations; the BFF calls identity server to server (token
  endpoint, JWKS, admin API; `apps/bff/src/oidc.ts`), and no code in `apps/` calls it from a browser (no `fetch` of
  `/.well-known` or the keys). So no `CorsConfigurationSource` exists, `cors` is disabled in both chains and no
  `Access-Control-*` header is ever sent. If a browser client ever needs discovery or the keys, add a narrow allow-list for those
  GET paths only (no credentials), never a wildcard on the API.
- **Paths open without credentials** (the application chain's `permitAll`, besides the sign-up, reset, claim and approval-link
  POSTs, the sign-in pages and the legal documents): `/actuator/health/**`, `/actuator/info`, `/error`, `/version` and, GET
  only, `/actuator/prometheus` (Y12, `METRICS_PATH` of libs/web; no session, no cookie). Every other actuator path is 401
  without a token and 404 with one (not exposed). Kong and the ingress route no `/actuator`; the NetworkPolicy admits only
  Prometheus and the callers. The scrape holds JVM, process, disk, Hikari/JDBC, executor, logback, `http.server.requests`
  (route templates as `uri`), `taxfiller.authz.decision.records`, `taxfiller.sealed.rows.old_key` (once the key rotation
  job has reported) and Spring Security's observations
  (`spring.security.authentications`, `.authorizations`, `.filterchains`, `.http.secured.requests`), whose tags name classes
  and filters, never an account; libs/web's `MetricTagGuard` replaces any address, UUID or long number. Test: `MetricsScrapeTest`.
- **Session cookie** (`SessionCookieCustomizer`): `HttpOnly`; `SameSite=Lax`; `Secure` when the issuer is https (or as
  `IDENTITY_COOKIE_SECURE` says, a real override either way); name `IDENTITY_COOKIE_NAME` (`__Host-` prefix only together with
  Secure: identity refuses to start with a `__Host-` name and a cookie that is not Secure, since browsers drop it). Lax is what
  the redirect flow needs: the BFF sends the browser to `/oauth2/authorize` with a top-level GET, which a Lax cookie accompanies,
  so a sign-in in progress (saved request, Google state, pending link) carries on; the sign-in form posts to the same site; the
  redirect back to the BFF needs no identity cookie. `None` would send it on cross-site subrequests for no benefit. CSRF
  protection (form token) stays on for the session pages.
- **Single sign-on that ends with the sign-in** (owner's decision 2026-12-15, replacing P09's `SignInSessionEnd`): identity's
  HTTP session lives on after `/oauth2/authorize` hands the client its code (Spring Authorization Server's default answer,
  30 idle minutes, Tomcat default, no absolute limit), so a new BFF sign-in or a link from the account page passes without a
  password while it lives. Each session carries a sign-in mark (`BrowserSignInMarks`, `model/BrowserSignIn`): the account,
  when it signed in (stamped by the session strategy of the form and `oauth2Login`, and by `AccountAuthentications.store`;
  a re-authentication puts the same mark back) and every authorization (`sid`) it handed a code for
  (`AuthorizationResponseRecorder`). `BrowserSessionGuardFilter` runs in both chains before the security context is read
  and invalidates the session when `BrowserSessionService` says no: an authorization it handed a code for no longer exists
  (the BFF's "Sign out" ends it by `sid`, a device signed out from the list, refresh token reuse, expiry), every session of
  the person was ended after the mark (`browser_session_cutoff`, written by `UserSessions.revokeAll`: sign out everywhere,
  account deletion, admin lock and sign out everywhere, password reset, a lost role, a member removed), or the account is
  locked, deleted or gone. **Staff get no single sign-on**: a code for the admin client ends the identity session right after
  it is issued, and a session that already handed codes to another client is ended when it asks for an admin code, so every
  admin sign-in asks for the password and the second factor (`StaffSignInTest`). The request goes on signed out, so `/oauth2/authorize` and the link page send to `/login`, which
  asks again (`SessionSecurityTest`). Every sign-in made here gets a new session id: the form login and `oauth2Login`
  through Spring's session fixation protection (kept in the composite strategy), sign-ins stored by
  `AccountAuthentications.store` through `changeSessionId()`.

## Sign-in, consent and second-step pages (D20)

- **One renderer for every page**: `PageLayout` (frame, language links, escaping, UTF-8 html response), `Msg` (every sentence in `bg` and `en`),
  `LoginPages` (sign-in, sign-out), `MfaPages` (code pages). `LoginPageController` draws `GET /login` and `GET /logout`; Spring Security still
  handles `POST /login` and `POST /logout` (`formLogin().loginPage("/login")`). Field names `username` and `password` and the form submit
  button are used by `packages/e2e`: do not rename them.
- **Language**: `?lang=bg|en` (kept in the session), else Accept-Language, else `taxfiller.identity.default-locale` (`bg`). Tone: "ти".
- **Failures**: `LoginFailureRedirect` sends a wrong password, an unknown address and a locked account alike to `/login?error`, one
  sentence that also names a possible 15-minute lock ("the email or the password is not right, or the account is paused ..."): no page
  confirms that an address has an account, and a right guess during a lock looks like a wrong one. The account state is checked only
  after the password (`passwordSignIn`, `AccountStateAfterPassword`), so every attempt costs one Argon2 check (an unknown address one
  against Spring's dummy hash, an account without a password one against a random hash) and `?error=unverified` ("not confirmed yet")
  is shown only to someone who typed the right password. `?error=locked` (still sent by a Google sign-in of a locked account) shows
  the same sentence.
- **Lockout counter**: `LoginAttemptListener` counts wrong passwords of the form (not while locked) and wrong deletion confirmations
  (`failed_logins`); five lock the account for 15 minutes. Only an accepted form password clears it (and a password reset): the
  `AuthenticationSuccessEvent` of a bearer-token call, a client authentication or a Google sign-in leaves it alone.
- **Links**: "Забравена парола?" and "Създай акаунт" go to `${PUBLIC_BASE_URL}/forgot-password` and `/sign-up` (the setting the mails use).
- **Styles and font under the CSP**: one stylesheet `/assets/identity.css` (classpath `assets/`, `spring.mvc.static-path-pattern=/assets/**`,
  `Cache-Control: max-age=3600, public, must-revalidate` plus Last-Modified), allowed by `default-src self`; no inline style, script or
  event handler anywhere (tested). Source Serif 4 Bold (SIL OFL, licence beside it) is self-hosted in `assets/fonts/` for headings; body text uses
  the system sans stack (Inter if installed). `/assets` is open to the MFA gate so the code pages get their styles. Light and dark follow
  prefers-color-scheme with the client tokens (`apps/client/test/identityPagesTokens.test.ts` fails when `identity.css` drifts from `tokens.ts`: colours, radius, type, AA contrast); no JavaScript is needed.
- **Consent page**: not built. Every client is first party and `requireAuthorizationConsent(false)`; the consent record is D15 ("Consents").

## Consents (D15)

- **Purposes** come from configuration only (`taxfiller.identity.consents.purposes.<key>`: `document`, `required`,
  `withdrawable`): `terms` and `privacy` (the privacy notice acknowledgement), both required and not withdrawable, and
  `health_data` (V13, below). A purpose
  names a legal `document` and takes its version from `docs/legal/versions.yaml` (V05, "Legal documents" below), the version
  `GET /v1/legal/{document}` serves; only a purpose without a document may set its own `version` (both: the start fails). Only purposes the legal documents in `docs/legal` define belong there; the privacy notice
  also names reminders beyond the service and marketing as voluntary; they are not built, so they are not configured
  [verify before adding one: wording and the code path that honours a withdrawal].
- **Health data (V13, Art. 9(2)(a) GDPR)**: purpose `health_data`, version `1` of its own (no legal document yet: the
  consent text is the client's screen; raise the version when it changes [verify: wording reviewed by counsel]), not
  required, withdrawable. The client asks for it on its own screen before any disability question or upload, never
  bundled with the terms. Withdrawing it stops the use and deletes the data: filing-service follows
  `user.consent_decided` and deletes the health answers of the person's own returns (filing-service SKILL, "Health
  data consent"); document-service does not follow it yet (no disability document kind today).
- **Events (V13)**: every recorded decision (not the sign-up's acceptance, not a repeat) is written to the outbox as
  `user.consent_decided {userId, purpose, version, decision}` in the deciding transaction (`ConsentEventRecorder`,
  `OutboxConsentEventRecorder`, wired in `ConsentConfig`); the subject sits under `user.>` on the IDENTITY stream.
  Authorised on the token `sub` with no `act` (owner in person), so the decider recorded is the actor.
- **Model**: `consent_record` is append-only; the newest row of a purpose wins (`id` order). V18 copied the legacy rows
  as `given` with channel null. A given consent is also written to the legacy `consent` table (expand then contract).
- **API**: `GET /v1/users/me/consents` (each purpose with `currentVersion`, newest decision, `requiresAcceptance`, and the
  history newest first) and `POST /v1/users/me/consents {purpose, version, decision, channel}`; owner in person
  (`account.manage`, a delegate gets 403). A consent is given only to the version in force (409 `outdated_version`), a
  required purpose cannot be withdrawn (409 `withdrawal_not_allowed`: deleting the account is the way out), an unknown
  purpose is 400 `unknown_purpose`; the same decision on the same version again adds nothing.
- **Sign-up**: `POST /v1/users` with `acceptTerms: true` records every required purpose at its version with `channel`
  (`false`: 400 `terms_not_accepted`; left out by an older client: no record, and `requiresAcceptance` asks after sign-in).
  The Google sign-up page records the same with channel `web`. Both go through `ConsentService` (`SignUpConsentRecorder`).
- **Erasure**: consents are removed with the account (`consent`, `consent_record` in `DEPENDENT_TABLES`), as the privacy
  notice says ("while the account exists"). No consent evidence outlives the account [verify: whether proof of
  acceptance must be kept for a limitation period].
- **Export**: the identity part lists the history (`kind`, `version`, `givenAt` = time of the decision, `decision`, `channel`).
- Code: `ConsentController`, `ConsentService`, `ConsentRepository`, `ConsentMapper`, `ConsentConfig`, model `Consents.kt`,
  event `ConsentEventRecorder.kt`; tests `ConsentTest`, `contract/EventContractTest`.

## Material changes of the legal documents (V07)

- **Which versions are material**: `material` decides only whether acceptance is asked again; every new version of `terms`
  is announced by e-mail whatever it says (`LegalDocument.announced`, ЗЗП чл. 147б, ал. 1), of `privacy` only a material
  one. Per document in `docs/legal/versions.yaml`: `material` (default true) and, for a
  version that is not material, `still-accepted` (the earlier versions whose acceptance still counts; required then, and
  only then) and `changes` (what changed, one text per language, at most 2000 characters). `LegalVersionsMapper` refuses a
  file where they disagree. `LegalDocument.accepts(version)`: the version itself or one it still accepts.
- **Who is asked** (`ConsentStatus.requiresAcceptance`, on today's date in Europe/Sofia): a required purpose whose newest
  decision is not a consent that counts for the version in force; but until the version's `effective` date an account
  that consented to an earlier version is not asked yet (no consent at all, or a withdrawn one, is asked at once; a draft
  without a date asks at once, as before). `GET /v1/users/me/consents` adds per purpose `document`, `effectiveDate`,
  `appliesOn` (the day it applies to this account, as its e-mail says), `material` and `changes`; the client shows the
  coming terms version in the app from 14 days before (`TermsChangeNotice`); the client's gate (flag `account.consent_gate`) sends the person to the re-acceptance screen
  at sign-in and when the app comes back to the foreground. Accepting is the ordinary `POST /v1/users/me/consents`
  (version and time in `consent_record`, the log line names user, purpose and version; the owner in person, so the
  `account.manage` decision record is the audit with `act` = `sub`).
- **The e-mail** (`LegalChangeNoticeService`, `LegalChangeNoticeJob`, `LegalChangeNoticeRepository`,
  `NotifyLegalChangeNotifier`, `LegalNoticeConfig`; flag `email.terms_changed`, off by default): every replica, every
  `legal-notices.interval` (PT1H), for each required purpose whose document has a version to announce with a date, from
  `lead-days` (14) before that date up to the date itself, every account with a verified address and no consent to that
  version gets `notify.email.requested` with template `terms_changed` (`date` the day it applies, `link`
  `<web app>/legal/<document>`, V16 `close_link` `<web app>/account`, the page where the account is deleted, which ends
  the contract; `reason` `legal.terms_changed`, the default locale). One per account, document and
  version: the row in `legal_change_notice` and the publish share a transaction (a failed publish rolls the row back and
  the run stops after its batch; the next run tries again), and the message id `terms_changed-<32 hex>` is derived from
  document, version and account, so a publish repeated after a lost commit is dropped by notification-service. Logs
  carry counts and user ids only. `legal-notices.enabled` false (the tests) switches the timer off.
- **One month to answer new terms (ЗЗП чл. 147б, ал. 2 and 3, terms 1.5)**: an account that accepted earlier `terms` is asked
  for a new version (`requiresAcceptance`) only from the day after one calendar month from its e-mail, or from the day the
  version applies if that is later (`NoticePeriod.termsAskedFrom`; told on 31 January, asked from 1 March). Without an e-mail
  on record the month counts from `effective`. No earlier consent, a withdrawn one, and the privacy notice: as before.
  Accepting sooner is possible at any time. Nothing else happens by itself after the month (counsel).
- **14 days' notice (V16, ЗЗП чл. 147б, terms 1.5)**: `NoticePeriod` (model): an announced version applies to an account no
  sooner than 14 days after that account's e-mail (`legal_change_notice.notified_at`, Europe/Sofia). The job puts the
  later of `effective` and the e-mail day plus 14 in `date`, and `ConsentStatus` (with `noticedOn`, read by
  `ConsentService` through `LegalChangeNoticeRepository.noticesOf`) does not ask that account before that day. The
  rule covers every announced version; one that is not material asks nobody again. An account never told (address
  not verified, or the flag off) is asked from `effective`, as before. The flag is on in the prod overlay
  (`ENVS.prod.flags` in `scripts/k8s-gen-overlays.mjs` → `IDENTITY_FLAGS_ENABLED`); the registry default stays off.
- Tests: `ConsentMaterialChangeTest` (who is asked when, V16 the notice period), `LegalVersionsMapperTest` (the fields and their checks),
  `LegalChangeNoticeTest` (the window, once only, a terms version that is not material, who is left out, a failed publish retried, the message id; own clock
  per run; V16: a late notice names and enforces the later day, the params with `close_link`), `VerificationEmailTest`
  (V15: the accepted versions in the command, none without consent, through the outbox in the transaction), `ConsentTest` (the new fields in the answer).

## Accountant terms and data processing addendum (V46)

A firm is bound by `accountant-terms` and `data-processing-addendum` (Art. 28 GDPR), an individual accountant by the first
(review L1-15). Code: `FirmAcceptanceController`, `AccountantAcceptanceController` -> `LegalAcceptanceService` ->
`LegalAcceptanceRepository` (`legal_acceptance`, V30), `LegalAcceptanceMapper`, model `LegalAcceptances.kt`
(`AcceptanceParty`, `AcceptanceStatus`). Tests `LegalAcceptanceTest`, `AccountantNoticeTest`.

- **Record**: firm id (null: for oneself), person, document, version, time; append-only, the newest row of a document counts. A
  firm's rows stay when the person deletes the account (the firm's contract; the id then names an empty record); a person's
  own go with the account.
- **At creation**: `POST /v1/firms` needs both documents, the first `POST .../accountant-profile` or `.../tier/upgrade` the
  terms, as `acceptances: [{document, version}]`, in the creating transaction. Left out: 400 `terms_not_accepted`; not the
  version in force: 409 `outdated_version`; a document that is not the party's: 400 `unknown_document`; each with
  `documents`. No flag: the rule is the contract. The version in force is the one `GET /v1/legal/{document}` serves, also in
  the days before its `effective` date and while it is a draft (as for consents).
- **Afterwards**: `GET|POST /v1/firms/current/acceptances` (`firm.read`; `firm.manage`, partner only, and the membership is read
  again, so a former partner's token binds nobody) and `GET|POST /v1/users/me/accountant-profile/acceptances`
  (`account.manage`). A delegated token reaches neither. `requiresAcceptance` is true for firms and profiles older than
  this rule, and after a material change from the day it applies.
- **New versions**: `LegalChangeNoticeJob` tells partners and individual accountants (`AccountantNoticeAudience`; an audience is a
  class in `NoticeAudiences.kt`) with template `accountant_terms_changed`, flag `email.terms_changed`, 30 days before
  `effective` (`LegalDocument.noticeDays`); told late, the version applies 30 days after the e-mail. For a firm the latest
  notice to one of its active partners counts. Only material versions, unlike `terms`. The consumer's month (ЗЗП чл. 147б) does
  not apply.
- **Nothing is blocked**: no firm or accountant is locked out when an acceptance is missing. A later gate belongs behind a flag of
  its own, off, reads `requiresAcceptance`, and must leave reading, export, ending the contract and accepting open.

## Legal documents (V05)

- **Source**: `docs/legal/<file>.<bg|en>.md` and `docs/legal/versions.yaml` (the one place a version and its date in force
  are written) are copied into the jar under `legal/` by `processResources` (build.gradle.kts; the Dockerfile copies
  `docs/legal`). `LegalConfig` loads them once at start (`LegalDocumentRepository`, `LegalVersionsMapper`) and refuses to
  start when a listed document lacks a language. Documents: `terms`, `privacy`, `cookies`, `accountant-terms`,
  `data-processing-addendum`; languages `bg` (default) and `en`. Today every version is `draft`, `effective: null`.
- **API** (public, `@NoPermission`, GET only, `permitAll` in `SecurityConfig`): `GET /v1/legal` lists documents, versions,
  dates and languages (JSON); `GET /v1/legal/{document}?lang=bg|en` answers the Markdown itself (`text/markdown`, not a
  JSON envelope) with `Legal-Version`, `Legal-Effective-Date` (absent while a draft), `Content-Language`,
  `Vary: Accept-Language`, `ETag: "<document>-<lang>-<version>"` (If-None-Match answers 304) and
  `Cache-Control: max-age=300, must-revalidate, public`. Language: `lang`, else the best `Accept-Language` match, else
  `bg`. Unknown document 404 `legal_document_not_found`; unsupported `lang` 404 `legal_language_not_found`.
- **One version**: `ConsentConfig` reads the version of a purpose's document from the same `LegalCatalogue`, so the
  version a sign-up or `POST /v1/users/me/consents` records is the `Legal-Version` served. Publishing a new version:
  edit both languages and raise `version` (and set `effective`) in versions.yaml in one change; `terms` and `privacy`
  then ask every account to accept again.
- **Material changes** (V07): `material`, `still-accepted` and `changes` per document, section "Material changes of the
  legal documents" (above).
- **Gateway**: not routed by Kong (identity's public surface there is the OIDC and sign-in paths only); clients read the
  documents through the BFF, which relays them (not built yet).
- Code: `LegalController`, `LegalDocumentService`, `LegalDocumentRepository`, `LegalVersionsMapper`, `LegalMapper`,
  `LegalConfig`, model `LegalDocuments.kt`, dto `LegalDtos.kt`; tests `LegalDocumentsTest` (every document and language
  equals docs/legal, negotiation, 404s, ETag and 304, the version a sign-up records is the version served, every text in
  docs/legal is listed), `LegalVersionsMapperTest`, `LegalEffectiveDateTest`.

## Signing keys (D08)

Access and id tokens are RS256. The keys live in `signing_key` (V6), not in memory, so every restart and every replica
signs and verifies with the same keys.

- **Row**: `kid`, `algorithm`, `state`, `public_jwk` (served as is), `private_key_enc` (PKCS#8 sealed with AES-256-GCM, key id as
  associated data, base64 `nonce | ciphertext | tag`; null once retired), and the times `created_at`, `activate_at`, `activated_at`,
  `retire_at`, `retired_at`. Unique partial indexes allow at most one `active` row and at most one waiting key.
- **KEK**: `IDENTITY_SIGNING_KEK`, base64 of 32 bytes, the same on every replica (Secret key `IDENTITY_SIGNING_KEK` in
  `app-credentials`, generated by `scripts/vm-k8s-apps.sh` / `vm-k8s-env-secrets.sh` from the `CHANGE_ME_B64_32` placeholder). The
  development default is public: the service refuses to start with it behind an https issuer, with a KEK that is not 32 bytes of
  base64, and with a KEK that cannot open the stored active key (never a silent new key).
- **States**: `published` (in the JWKS, verifies; a waiting new key, or the old key during the overlap), `active` (signs, exactly
  one), `retired` (not served, private half deleted).
- **Rotation** (`SigningKeyService.tick`, every replica every `check-interval` 5 min and at start, all under
  `pg_advisory_xact_lock`, so a due step happens once): no key at all: create one active; waiting key due
  (`activate_at <= now`, `activation-delay` 1 h after it was published): it becomes active, the former active key stays published and
  gets `retire_at = now + retire-after` (2 h: above the 10 min access token and the 30 min id token); `retire_at` reached: retired; the
  active key older than `rotation-period` (30 d, from activation) and nothing waiting: a new key is created `published`. So a key is
  in the JWKS 1 h before it signs, and an old key is in it until every token it signed has expired. A replica activates a key only
  if it can open it.
- **Serving**: `SigningKeyRing` caches what it read for `cache-ttl` (60 s); `/oauth2/jwks` and the `JwtDecoder` use every published
  and active key (public halves only), the `JwtEncoder` uses only the active key (`ActiveKeyJwkSource`) and puts its `kid` in the
  header. A token with an unknown `kid` makes the ring reload (at most every 5 s). Resource servers cache the JWKS themselves; the
  1 h delay is what makes that safe.
- **Runbook, rotate now**: `update signing_key set activate_at = now() where state = 'published' and activated_at is null` activates a
  waiting key at the next check; to force a new key set the active key's `activated_at` into the past (older than
  `rotation-period`) and wait one check interval, then activate as above. Emergency (key leaked): do both, then
  `update signing_key set retire_at = now() where state = 'published'` once the new key signs; tokens signed with the old key stop
  verifying at once. **Rotating the KEK** (P07, runbook 5.2): set `IDENTITY_SIGNING_KEKS` (`kid:base64key,...`) and
  `IDENTITY_SIGNING_KEK_ACTIVE`, keeping `IDENTITY_SIGNING_KEK` while unprefixed keys remain (`KeyedKeyWrapper`: new private
  halves are stored `kekId:base64`, the signing kid stays the associated data); the re-seal job re-wraps `private_key_enc` under
  the active KEK (compare-and-set; a key retired meanwhile is left), so no signing key changes and nobody is signed out. Remove the
  old KEK when `pnpm keys:status --retire <id>` passes. A KEK lost while it still wraps a key: `delete from signing_key` (all tokens
  invalid, everybody signs in again; refresh tokens survive because they are opaque) and restart.

## Deletion of a firm or a client group (V48, [ADR 0007](../../docs/adr/0007-deletion-of-a-firm-and-of-a-client-group.md))

Flag `firm.data_erasure` (default **off**: the routes are 404 and no request moves on; a deletion that already started is finished). This
service holds the request for both; practice-service says whether a client group exists.

- **Request** (`FirmErasureRequestService`): `POST /v1/firms/current/erasure-requests {clientId?, handover}`, an active partner in person
  (membership from the database, no `act`) with a recent sign-in (G17). One open request per scope; 409 `erasure_pending`.
- **Second confirmation** (`.../{id}/confirmation`), again with a recent sign-in: another partner. The person who asked confirms only in a
  firm that had no other partner from `firm-waiting` before the request until now (`FirmPartnerRepository`, `membership.partner_until`,
  V32, set by a trigger when somebody stops being an active partner; else 409 `second_partner_required`), and a day later at the
  earliest (409 `confirmation_too_early`). Unconfirmed for 7 days: `expired`. **Cancelling** (`.../cancellation`) is any partner's
  until it started.
- **Progress** (`FirmErasureProgressService`, job every 5 minutes): while `waiting` it asks the services every day (a new `round`). It starts
  when `notBefore` has come (**30 days** for a firm, **7** for a client group, proposals for the owner) **and** every expected service
  answered the present round without a reason. Silence is never consent.
- **Start** (`FirmErasureStart`, one transaction): memberships end and the clients' grants to the firm are revoked with their usual events,
  identity marks its own part, the deletion is announced; then every day again until all confirmed, after 3 days with an error in the log.
- **Expected services**: `taxfiller.identity.firm-erasure.expected-services` (`FIRM_ERASURE_EXPECTED_SERVICES`); identity itself is added. A
  service without code for it stays on the list and shows as `missing`, so nothing can start before it has some.
- **Notices**: `notify.requested` with `firm.deletion_requested`, `_confirmed`, `_cancelled` to the other partners and to whoever was one
  within `firm-waiting` before the request, never to who acted; no refs, nobody named.
- **The workspace's managed clients**: the start locks the taxpayers nobody claimed, cancels their open claims, keeps their ids with the
  request (`taxpayer_ids`) and names them in every `identity.firm.deleted.v1`; filing-service deletes exactly their returns.
- **State**: `GET /v1/firms/current/erasure-requests` (partners), `GET /v1/admin/firm-erasures?status=`, `/{id}` (staff,
  `admin.users.read`, also after the firm is gone). Tables `firm_erasure_request`, `firm_erasure_service` (V31): ids, codes, counts, times.
- **Own part** (`repository/IdentityErasure.kt`, one rule per table; `FirmErasureCoverageTest` fails for a table without one): members,
  absences, invitations, portal contacts, sign-up origins and the workspace's managed clients go. The `firm` row stays as an empty shell
  because `legal_acceptance` and people's own grants name it. `portal_contact.client_id` (V31) says which rows a client group has; rows
  from before it are null and go only with the firm.
- **Not built**: screens; a way for staff to stop a request.

## Data export (M14)

`GET /v1/users/me/export` returns the owner's account data: account (id, email, verified, status, roles, times),
consents, a summary of the signed-in devices (label and times; no session id), the phone number and `mfa.enrolled` as yes or no.
V49 (`AccountExportRecords`): `linkedAccounts` (Google's id of the person and the time of linking; only here, never on a
screen), `accountantProfile` (without who decided), `accessGiven` (grants of `delegation_grant` the person gave, also ended;
grants they hold are their clients' data) and `acceptances` (V46).
Never the password hash, the second-factor secret, recovery codes or tokens. Owner in person only (`act` gives
403 `owner_in_person_required`), `Cache-Control: no-store`, one log line with counts. Controller
`AccountExportController`, service `AccountExportService`, `ConsentRepository`, mapper `ExportMapper`; test
`AccountExportTest`. The BFF joins it with the other services' exports: [contracts/events/export.md](../../contracts/events/export.md).

## Security notices (U06, U07)

`SecurityNotifier` (`service/`) asks notification-service, through the same `EmailCommandSender` and the identity outbox (OP21), for `password_changed`
(after a completed reset or a change while signed in, G17a), `two_factor_changed` (second factor activated, recovery codes replaced), `sign_in_method_changed`
(Google linked or unlinked, GS07) and `new_sign_in`. Params are the
day (Europe/Sofia) and a link to `<publicBaseUrl>/account/security`; never a device, place, address or code. A sign-in counts as new
when its coarse "Browser on System" label (`UserAgentSummary`) is not yet in `known_device` for the account and the account already had
another one: the first sign-in is silent. `known_device` keeps `sha256(userId|label)` and a date, no User-Agent or IP; erased with the
account. G17a sends `email_change_confirm` (to the new address) and `email_changed_notice` (to the old one), section "Changing the
password and the e-mail"; a password changed while signed in sends `password_changed` as the reset does. There is no second-factor
disable endpoint yet. Tests: `SecurityNoticesTest`, `AccountChangeTest`.

## Sign in with Google (GS, [ADR 0002](../../docs/adr/0002-google-sign-in-through-identity-service.md))

Google signs a person in to identity-service, which then issues our own tokens; nothing else sees a Google token and none is
stored. Behind the flag `identity.google_sign_in` (default off, read through `libs/flags`, `IDENTITY_FLAGS_ENABLED`) and a
client id: either missing makes every Google path 404 and hides the button.

- **Protocol** (`config/GoogleClientConfig.kt`): Spring `oauth2Login` in the application chain; code flow with PKCE (S256), `state`
  and `nonce` in the identity session (no new cookie); scopes `openid email`; redirect URI `<IDENTITY_ISSUER>/login/oauth2/code/google`.
  The ID token is checked by the provider's JWKS plus `iss` (`https://accounts.google.com` or `accounts.google.com`), `aud`, `azp`,
  `exp`, `iat` and `nonce`; no userinfo call. Only `sub`, `email` and `email_verified` are read; `email_verified` must be true.
  Discovery is read lazily (retried after 30 s, refreshed daily), so a Google outage does not stop the start. Google's access and
  ID tokens are dropped after the callback (`ForgetfulAuthorizedClientRepository`).
- **Accounts are keyed on Google's `sub`** (`external_identity`, V13; unique per provider and subject), never on the address.
  Callback outcomes (`service/ExternalSignInService.kt`): a known `sub` signs that account in; an unknown `sub` whose address
  belongs to an account goes to the sign-in page with "sign in with your password to link" (`?google=link`): the password of
  that account in this browser session makes the link (an address match alone never merges); an unknown `sub` with a new address
  goes to the terms page (`/login/google/terms`), whose acceptance creates the account. The pending state is in the session,
  10 minutes, single use, cleared by any other sign-in start. While the link waits, the sign-in page fills the e-mail field
  with the address of that account, read by the account id held in the session (never from the query string), and puts the
  focus on the password. The field stays **editable**: the link is bound to the account id, not to the typed address, so
  typing another address only signs in to that other account and drops the waiting link, while a read-only field would
  leave a person who came here by mistake no way to use another account on this page.
- **New account**: e-mail = the Google address at creation, counted verified; no password (`password_hash = "!"`); consent
  `terms` recorded at the version in force (docs/legal/versions.yaml); `user.registered` and `user.verified` with `method: google`. The person may set a
  password later through the password reset (the address is theirs).
- **Address changes at Google**: our address is not changed and the link stays on `sub`; the account's own address changes only
  through our own flow. A later sign-in where Google says `email_verified=false` is refused (`google_unverified`), even for a linked
  `sub`.
- **Second factor**: Google replaces the password, not the code. Accounts with a second factor (and firm members, who must have
  one) go to `/login/otp` after Google exactly as after a password. Tokens of a Google sign-in carry `amr` `["fed", ...]`.
- **Refused**: staff accounts (any staff role) and the admin client, at the start, at the callback, in `AdminClientGuardFilter` and
  in `AccessTokenClaims`; locked and unverified accounts; a `sub` already linked to another account (`google_in_use`); an account
  that already has a different Google account (`google_already_linked`).
- **Self-service** (`/v1/users/me/sign-in-methods`, `account.manage` on SELF): list, start a link (a 10-minute single-use ticket
  for `/login/google/link`, which also needs an identity session of the same account; the way back is
  `<web>/account/security?google=linked|<reason>`), unlink. **A Google-only account cannot unlink** (409 `last_sign_in_method`)
  until it sets a password through the reset. Link and unlink send `sign_in_method_changed`. Deleting a Google-only account
  needs a fresh Google sign-in of the linked account (section "Account deletion and erasure").
- **Events and admin**: `user.registered`, `user.verified`, `user.login_failed` carry `method` (`password`|`google`), never an
  address or `sub`. The admin API shows `signInMethods`; staff never see Google's `sub`. Logs carry OAuth error codes only.
- **Config**: `GOOGLE_ISSUER` (default `https://accounts.google.com`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (must be set
  when the flag is on and the issuer is https, else the start fails), `IDENTITY_FLAGS_ENABLED`;
  `taxfiller.identity.google.*` (pending-minutes 10, link-ticket-minutes 10, connect-timeout 5s, read-timeout 10s, terms-url,
  privacy-url).
- **Tests**: `FakeOidcProvider` (in-process discovery, JWKS and token endpoint that checks PKCE and client auth),
  `GoogleSignInTest`, `GoogleLinkingTest`, `GoogleSignInOffTest`, `AccountReauthenticationTest`. By hand: the optional `mock-oidc` compose service (profile
  `mock-oidc`, `ghcr.io/navikt/mock-oauth2-server`): `GOOGLE_ISSUER=http://localhost:8189/google`, any client id and secret, flag
  on; its login page takes any subject and makes `<subject>@example.test` with `email_verified` true [verify against the mock's
  token-callback docs].

## Configuration schema (F02a)

`config.schema.yaml` declares every environment variable the service takes (property, type, default, secret);
`pnpm config:check` compares it with `application.yml`, the deployment, the overlays' patches and the secret templates
([docs/engineering/configuration.md](../../docs/engineering/configuration.md)). Identity makes no service-to-service call
with a token, so it has no client of `libs/contract-clients`; it is their target (`ContactInvite`, `ContactPoints`, `Workspace`).
