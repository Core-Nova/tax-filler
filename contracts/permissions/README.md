# Permission catalogue

[catalogue.yaml](catalogue.yaml) is the one list of what a caller may do on the platform, who holds each
permission and why a request is refused. Its shape is [catalogue.schema.json](catalogue.schema.json).
The [decision function](#decision-function) evaluates it, checked by shared [test vectors](#decision-test-vectors).
Every Kotlin service decides with it since PV06: endpoints declare `@Requires("<permission>")` (or
`@NoPermission(reason)`), enforced by [libs/web](../../libs/web/README.md); an endpoint whose service decides itself
(the record comes from another service, or a list is filtered) declares `@DecidedInService("<permission>", reason)`.
Since PV07 every contract operation names its permission and the [endpoint matrix](#endpoint-matrix) checks the two
agree; the BFF and document-service do not use the decision function yet.

## What is in it

| Section | Meaning |
| --- | --- |
| `permissions` | `<resource>.<action>` keys with a one-line description, an `audience` (`user`, `staff`, `firm` for members of the firm that owns the record, `portal` for a client's portal contacts, `workspace` for accountants in their own workspace or as custodian, AC04) and `inPerson`. An in-person permission is held only by the owner acting without a delegate (approve, submit, delete or export the account, create a grant, reveal personal identifiers). Services in `serviceSets` are not people and are exempt. |
| `conditions` | Closed list of extra checks a bundle may attach to one permission: `secondApprover`, `breakGlass` (support reads user data only in a recorded break-glass session, read only), `ownGrant`, `slotAvailable` and `tierAccountant` (AC04). `jurisdictionOpen` is attached to no bundle: like `case_locked` it holds for `case.create` and `jurisdiction.pack.read` on every relationship but staff. |
| `roles` | Exactly the role names of `Role` in [libs/security](../../libs/security/README.md) `Principal.kt` (a Kotlin test fails when they differ). User roles grant nothing by themselves; their data access comes from the relationships. Staff roles list their permissions; a `conditional` permission is held only while its condition holds. |
| `firmRoles` | Roles held in the active firm (token `ws_roles`): `partner`, `accountant`, `assistant`, `reception`, `read-only`, each with its bundle. Not the platform `roles`. See [Firms](#firms). |
| `relationships` | `member`: an active member of the record's firm, with the bundle of each firm role. `contact`: a client's portal contact, with the rights the firm gave them. `owner`: the subject acting on their own data, holds every user permission. `delegate`: acts under a grant; each grant scope maps to one permission (`scopes`), and may revoke and use (`grant.use`, the token exchange) only the grant it acts under (`ownGrant`). The grant's tax years and countries still apply. `custodian`, `workspace`, `everyone`: see [Workspaces and custody](#workspaces-and-custody). |
| `serviceSets` | What a service may do with its own client token. No such client is registered in identity-service yet: `clientId` is the planned id (`taxfiller-<service>`) and `registered: false`. |
| `denyReasons` | Closed list of reason codes for a refused request (`workflow: true`: returned by a record's state machine guard, such as `reviewer_must_differ`, or by a service's own check, such as identity's `accountant_not_verified`; never by the decision function) (`audit_unavailable`, a 503, is not one). A record the caller may not know about is 404 with the record's own code; any other refusal is 403 with the reason as `code` (`DenyReason` in each OpenAPI file; the client shows a message per reason, `apps/client/src/i18n/errorMessages.ts`). |

## Generated code

`pnpm authz:gen` ([scripts/authz-gen.mjs](../../scripts/authz-gen.mjs)) checks the cross references (every
bundle names existing permissions and conditions, descriptions at most 80 characters) and writes:

| Language | File |
| --- | --- |
| Kotlin | `libs/security/src/main/kotlin/bg/taxfiller/security/authz/Catalogue.kt` (enums, bundles, service sets, deny reasons, `AllowedRoles.SQL_CHECK` for the role column check) |
| TypeScript | [packages/authz](../../packages/authz/README.md) `src/catalogue.generated.ts` |
| Python | `services/document-service/src/docscan/authz/catalogue.py` |

The generated files are committed. `pnpm authz:check` regenerates in memory and fails when a committed file
differs; it runs in `pnpm lint`. Never edit a generated file: change `catalogue.yaml` and regenerate.

## Decision function

`decide(subject, permission, resource, context) → Allow(relationship, bundle, needsSecondApprover) | Deny(reason)`.
Kotlin: `CataloguePolicyDecider` in [libs/security](../../libs/security/README.md) (PV04); TypeScript (`packages/authz`, `decide.ts`) and Python (`docscan.authz.decide`) follow (PV05) and
must pass the same [vectors](#decision-test-vectors). Kotlin services use it through `@Requires` (PV06): `not_found` is
answered 404 (with the record's own code, such as `case_not_found`), every other reason 403 with the reason as `code`.

1. **Relationships** the subject has to the resource, in this order: `service` (a service token whose name is a
   `serviceSets` key; nothing else counts for it), `owner` (person, no actor, `sub` = resource owner), `delegate` (actor
   present, `sub` = resource owner, a grant present), or `custodian` (actor present, no grant, see
   [Workspaces and custody](#workspaces-and-custody)); with an actor only these and `everyone` count), `workspace`
   (person in person in their own workspace), `staff` (person, no actor, one candidate per staff role held, in catalogue
   order), `everyone` (any person, reference-data records only: jurisdiction packs). The first candidate whose bundle
   holds the permission (plainly or conditionally) is used, so a staff member who owns the record acts as owner for
   user permissions. No candidate at all: `staff_role_required` for a staff permission asked by a person,
   `tier_required` for a workspace permission asked on the personal tier, `not_found` otherwise.
2. **No candidate holds the permission**: an in-person permission asked with an actor or by staff →
   `owner_in_person_required`; a staff permission asked by a person → `staff_role_required`; a workspace permission
   asked on the personal tier (first candidate not staff) → `tier_required`; otherwise (and always for services)
   `permission_missing`. A delegate holds the permissions its grant scopes map to (`relationships.delegate.scopes`).
3. **Conditions** of the chosen candidate: delegate grant revoked (id in the context's revoked set) or ended
   (`now` ≥ `expiresAt`; no end means open) → `grant_expired`; resource tax year set and not in the grant years →
   `grant_year_mismatch`; staff session without `otp` or `mfa` in `amr` → `second_factor_required`; staff session whose token was not
   issued to a `staffClients` client (`azp`, today only `taxfiller-admin`) → `staff_client_required`; `breakGlass` without
   a ticket, or with a session opened for another user than the record's owner → `break_glass_required`; `ownGrant` (delegate `grant.revoke`, `grant.use`) on a grant other than its own (resource id ≠
   grant id) → `permission_missing`; `case.write`, `document.upload` or `filing.prepare` on a locked resource →
   `case_locked` (for every relationship, services included). AC04 adds, in this order: a grant whose `countries` do
   not hold the record's `country` → `grant_country_mismatch` (after `grant_expired`, before the year); a custodian
   whose `ws` is not the record's workspace → `workspace_mismatch` (after `member_inactive`); `case.create` or
   `jurisdiction.pack.read` on a record whose jurisdiction is not open → `jurisdiction_not_open` (any relationship but
   staff; after the staff client check, before the conditional entries); `tierAccountant` → `tier_required`;
   `slotAvailable` → `slot_limit_reached`.
4. **Allow** with the relationship and bundle name (`owner`, `delegate`, the role name or the service name).
   `secondApprover` allows with `needsSecondApprover: true`; the caller runs the approval workflow.

## Workspaces and custody

Phase AC (design doc tab "Countries, years & accounts", section Auth). The resource may carry `country` (its
jurisdiction), `workspace` (the workspace that holds it: a managed taxpayer's records name the custodian workspace,
the workspace's own records, such as its clients and slots, name the workspace itself) and `jurisdictionOpen` (the pack
registry's answer for its country and year; missing is closed). The subject carries `tier`, the acting person's
account tier (`tier`, or `act.tier` on an exchanged token; missing reads as personal). The context may carry `slots`
(`used`, `limit`, `held`: the workspace's client slots for the season and whether the taxpayer already holds one;
missing refuses `slotAvailable`; AC08: billing-service serves them, `GET /v1/workspaces/{id}/slots/{season}/facts`, and ADMIN sets the number bought with `slots.manage`). Services supply all of these; none is read from another service per request.

1. **custodian**: an exchanged token (actor present) **without** a grant, with `ws`, whose `sub` is the record's
   owner (the managed taxpayer) on a record held by a workspace. Bundle: the delegate's case and document permissions,
   `case.create` (`slotAvailable`) and `client.archive`, `workspace.read`, `slots.read` (`tierAccountant`); never the
   in-person ones (the client approves by a one-time link, AC07). Its `ws` must be the record's workspace, else
   `workspace_mismatch`. Another taxpayer's record (another `sub`) has no relationship: `not_found`.
   **Approval link (AC07)**: filing-service decides `case.read` and `filing.approve` on its two `/v1/approval-link/*`
   routes itself, on identity's approval token (header `X-Approval-Token`, audience `taxfiller-approval-link`, which
   every bearer check refuses): `sub` the managed taxpayer, `act.sub` `link:<id>`, `amr` `[link, otp]` and the binding
   `apl` (case, version, workspace). Allowed as `owner` with bundle `approval_link` and actor `link:<id>`; the binding
   must still match the case (same taxpayer and workspace, `awaiting_client_approval`, same version).
2. **workspace**: a person in person whose `ws` has **no** `ws_roles` (their own workspace, AC03; a firm's `ws` always
   has roles, so it is never taken for one) and equals the record's workspace. Bundle: `workspace.read`,
   `workspace.manage`, `client.create`, `client.archive`, `client.invite`, `slots.read`, all `tierAccountant`. It
   holds no case permission: a client's case is worked on only through the custodian token, one taxpayer at a time.
3. **everyone**: any person, only on reference-data records (resource type `jurisdiction_pack`; no owner, firm or
   workspace), tried last. A case, document or account record whose owner is missing is never reference data: it
   stays `not_found` for everyone, so a 403 never reveals that it exists. Bundle:
   `jurisdiction.pack.read` (open packs; `ADMIN` reads drafts through the staff relationship).
4. A person without any relationship asking a `workspace` permission on the personal tier → `tier_required` (not
   `not_found`: nothing about the record is revealed). Another workspace's records → `not_found`.
5. A delegate holds `case.create` only with the grant scope `case:create` (planned with AC05; not yet in
   `Scopes.ALL_DELEGABLE`, so no invitation can name it) and then needs `slotAvailable`.
6. `ws` is a claim, not proof. A service deciding workspace or custodian records passes a `ws` without roles only after
   `WorkspaceClaims.verified` (Kotlin `Subjects.ofVerified(principal, membership)`). One exception: billing-service's slot
   facts route takes a custodian token's `ws` as identity signed it at the exchange (identity's membership endpoint answers
   no exchanged token), only for that token's own taxpayer (services/billing-service/SKILL.md, "Custodian on the facts route").

7. **`ws` is a firm only with `ws_roles`** (before flag `identity.own_workspace_claim` goes on). Services that read `ws`
   as a firm id (firm lookups, firm records, per-firm settings, flag targeting) go through `FirmClaims.firmClaim` /
   `firmOrNull` (libs/security, Kotlin) or `Principal.firm` (document-service); a `ws` without `ws_roles` then behaves
   like no `ws`: no firm data (404) and the flag is not targeted by it. Safe now, each with a `SoloWorkspaceTest` (or
   `test_firm_files.py`): notification-service, compliance, conversation, insights (flag gate, record mappers,
   `FirmPermissions`), practice, work, document-service, audit-service (`audit.read.firm`) and billing-service
   (flag gate, `RequestActiveFirm`, `RecordDtoMapper`, the `ACTIVE_FIRM` routes). Nothing is left: every service ignores
   a `ws` without `ws_roles`. The AC08 client slots of billing-service are per workspace (solo ones included) by design.

## Firms

Phase AX (design doc tab "Firm workspace architecture"). A firm record carries `firm` (the owning firm) and usually
`client` (its client group) on the resource; the decision context adds three projections each firm service keeps
from events: `inactiveMembers` (`member.deactivated`), `restrictedClients` (restricted client id to the members
assigned, `client.access_changed`) and `portalAccess` (contact to client to the portal permissions given).

1. On a firm record only firm relationships count. A person acting in person (no actor) whose `ws` equals the
   record's firm is a **member** (one candidate per firm role in `ws_roles`, catalogue order) and, with `contact` in
   `ws_roles` and portal access to the record's client, a **contact** (the contact bundle narrowed to those rights).
   Another firm, no `ws`, a delegated token, platform staff: no relationship, `not_found`.
2. A restricted client does not exist (`not_found`) for a member not assigned to it unless a role holds
   `client.restricted.read`.
3. A permission only the partner role holds → `partner_only`; other missing permissions → `permission_missing`.
4. A member or contact in `inactiveMembers` → `member_inactive` (the token may live 10 more minutes; this refuses at once).
5. Members need a second factor (`second_factor_required`), as staff do; contacts do not.

**The firm owns the client (AF04).** Firm records are keyed by `firm_id` and the client group, never by a member: an
assignment (practice-service) only says who works on a client group (lead, backup, team) and, when `restricted`, who
else may not see it. On an unrestricted client the firm-wide role rules above decide; on a restricted one any member
assigned to it (lead, backup or team) acts with their role's permissions, everyone else gets `not_found`. Each firm
service decides for itself from its own projection; a client it has no row for is unrestricted, a member it has not
heard of is active (the token already proves membership), and only practice-service, which names the people, asks
for more: every id an assignment adds must be a member identity announced as active (`not_member` otherwise).
Bounds when someone leaves: **leaving the team** of a restricted client takes effect in practice-service in the same
transaction and in every other firm service when it has consumed `practice.client.access_changed.v1` (normally
seconds; while a consumer is down, until it catches up, the stream keeps 30 days). **Leaving the firm** refuses the
member (`member_inactive`) once `identity.member.deactivated.v1` is consumed, and at the latest when their access
token runs out (10 minutes): identity issues no firm token for an inactive membership. Their records, assignments and
history stay with the firm; their id stays on the assignment until someone edits it (an edit never has to re-check
ids already on it). Every audit entry of a firm service names both the member (decision record `subject`, `actor`
for an impersonation; `actor_id` of a history line) and the firm (`firmId`; the refusal of a record not found names
the caller's active firm through `ResourceOwnerLoader.firmOfMissing`), checked in the source of every firm service
by `scripts/firm-audit-coverage.test.mjs` (in `pnpm authz:check`) and at run time by practice-service's
`FirmAuditTest`.

**Every read or write of another person's data is recorded (O02).** `scripts/audit-coverage.test.mjs` (in
`pnpm authz:check`) holds every route of every Kotlin service to `@Requires` (the guard records), `@DecidedInService`
whose permissions are decided in a recording file of the service, or a `@NoPermission` route reviewed in its
`NO_PERMISSION` list (anonymous proof tokens, sign-in pages, rule pack data, stateless computation, operational hooks; or
`recordedIn`, a file that records the read itself, such as identity's contact points); a `PolicyDecider.decide` outside
a recording file, a deciding service without a `DecisionRecorder`, a staff `admin.users.*` route on one account decided on
the platform record, an unreviewed own-token service call (`contracts/service-calls.yaml`) and a document-service
taxpayer route that skips `_load`/`_require_scope` all fail it. A service reading a person's data with its own token
decides a catalogue permission of its service set (`account.contact.read` for `notification-service`), so the record
names the person as `owner`.

The `ws` and `ws_roles` claims are issued by identity-service from AX04; until then no token has them and every firm
record answers `not_found`.

## Decision test vectors

[vectors.yaml](vectors.yaml) holds the cases every implementation runs; plain YAML (no anchors, no tags, times as quoted
ISO-8601 strings, grant scopes quoted), so any YAML 1.1 or 1.2 loader reads it the same. Synthetic ids only.

| Key | Shape |
| --- | --- |
| `version` | `1` |
| `context` | Defaults for every case: `now` (ISO-8601 instant), `revokedGrants` (grant ids), `inactiveMembers` (subs), `restrictedClients` (client id → subs), `portalAccess` (contact sub → client id → permission keys), `slots` (optional: `used`, `limit`, `held`). |
| `subjects` | Map of name → subject. With `service: <serviceSets key>` it is a service token. Otherwise a person: `sub`, `actor` (optional, `act.sub`), `roles` (role names), `ws` and `wsRoles` (optional: active firm and firm roles, or without roles an own or custodian workspace), `tier` (optional: the acting person's tier), `grant` (optional: `id`, `scopes`, `taxYears`, `expiresAt` optional, `countries` optional, default `[BG]`), `amr`, `azp` (optional), `breakGlassTicket` and `breakGlassSubject` (optional: the support ticket of an open break-glass session and the user it was opened for). |
| `resources` | Map of name → `type`, `id`, `owner` (absent: platform record), `taxYear` (optional), `locked` (default false), `firm` and `client` (optional: a firm record), `country`, `workspace` (optional) and `jurisdictionOpen` (default false). |
| `cases` | List of `name` (unique), `subject` and `resource` (names from the maps above), `permission` (catalogue key), `context` (optional; each field it names replaces the default), `expect`: `{decision: allow, relationship: owner\|delegate\|staff\|service, bundle, needsSecondApprover (default false)}` or `{decision: deny, reason: <denyReasons key>}`. |

Unknown keys are an error. The Kotlin runner (`PolicyVectorsTest`) also fails when the file stops covering every deny
reason except the workflow ones, every relationship, every firm role, every in-person permission asked with an actor, a locked case, a second-approver allow and
every service set; add a case when the catalogue grows. The AC04 cases include the cross-client attempts (a custodian
token of workspace A on a client of workspace B, a custodian of client A on client A2 and on another workspace's
client, a BG grant on a DE case, an accountant reading another workspace).

## Decision records

Since PV08 every decision becomes a decision record, event `audit.decision.v1` ([events/audit.md](../events/audit.md)):
`PermissionGuard` (libs/web) hands each decision to `DecisionAudit` (libs/security), which samples owners' own allows,
writes the rest through the service's outbox and refuses a staff member's or a delegate's request with 503
`audit_unavailable` when the record cannot be written. The builders are `DecisionRecords` (Kotlin), `toDecisionRecord`
(`packages/authz`, `src/record.ts`) and `docscan.authz.to_decision_record`.

[decision-records.yaml](decision-records.yaml) holds the shared examples all three run (`DecisionRecordsTest`,
`test/record.test.ts`, `tests/test_decision_records.py`); plain YAML, synthetic UUIDs only.

| Key | Shape |
| --- | --- |
| `version` | `1` |
| `defaults` | `service`, `time` (ISO-8601 instant), `sampling` (`ownerReadRate`, `ownerWriteRate`) for every case |
| `subjects` | Map of name → `sub`, `actor` (optional), `roles`; or `service: <serviceSets key>` |
| `resources` | Map of name → `type`, `id`, `owner` (optional), `taxYear` (optional), `firm` (optional: the firm of a firm record, the record's `firmId`) |
| `cases` | `name`, `subject`, `permission`, `resource`, `decision` (as `expect` in `vectors.yaml`), `decisionId`, optional `requestId`, `traceId`, `service`, `time`, `sampling`; `draw` (the random number in `[0, 1)` the sampling compares, kept when `draw < rate`); `expect`: `recorded` (kept by sampling), `failsClosed` (a lost record refuses the request), `record` (the payload, every key present) |

## Endpoint matrix

Every operation in [contracts/openapi](../openapi) says what it needs (PV07, which absorbs P01):

- `x-permission`: a catalogue key, or a list of keys (all are needed), or `none`;
- `x-permission-reason`: required with `none`, one short line (public, anonymous, a sign-in step, no user data);
- `x-permission-note` (optional): a condition the key alone does not say, such as `?reveal=egn` needing
  `case.personal.reveal`;
- the 403 of a checked operation is `#/components/responses/Forbidden` (code a `DenyReason`), never the generic
  problem; every file with a checked operation defines `DenyReason` equal to `denyReasons` here.

`pnpm contracts:check` (in `pnpm lint`; [scripts/contract-permissions.mjs](../../scripts/contract-permissions.mjs))
fails when an operation lacks `x-permission`, names an unknown key, still carries `x-scopes`, `x-roles` or
`x-subject-rule`, or a contract names a retired error code. For the Kotlin services it also reads the controllers
([scripts/kotlin-endpoints.mjs](../../scripts/kotlin-endpoints.mjs)) and matches them to operations by HTTP method and
path (path variables by position): each controller endpoint must be in the contract and declare the same keys
(`@Requires` or `@DecidedInService`) or `@NoPermission` for `none`; an operation without a controller is allowed
only with `none` (actuator, OIDC and form login are served by Spring). [endpoints.md](endpoints.md) is the generated
matrix; `pnpm contracts:matrix` rewrites it and the check fails when it is stale.

Limits of the scanner (it reports, never guesses): mapping paths and permission keys must be string literals, a
method-level `@RequestMapping` needs `method = [...]`, and routes added outside annotated controllers are not seen.
The BFF, document-service, admin-service and notification-service are not compared with code (admin-service is
described through the BFF's `/api/admin` routes; notification-service has no contract file).

## Change rule

Adding a permission, role, condition or reason is additive. Renaming or removing one is a breaking change for
every service that checks it: do it in the same commit as the code that stops using it. A new role also
needs the identity-service migration for the role column (`AllowedRoles.SQL_CHECK` has the expression).

Back to [contracts](../README.md) · index of every document: [docs/README.md](../../docs/README.md).
