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
| `permissions` | `<resource>.<action>` keys with a one-line description, an `audience` (`user`, `staff`, `firm` for members of the firm that owns the record, `portal` for a client's portal contacts) and `inPerson`. An in-person permission is held only by the owner acting without a delegate (approve, submit, delete or export the account, create a grant, reveal personal identifiers). Services in `serviceSets` are not people and are exempt. |
| `conditions` | Closed list of extra checks a bundle may attach to one permission: `secondApprover`, `breakGlass` (support reads user data only in a recorded break-glass session, read only), `ownGrant`. |
| `roles` | Exactly the role names of `Role` in [libs/security](../../libs/security/README.md) `Principal.kt` (a Kotlin test fails when they differ). User roles grant nothing by themselves; their data access comes from the relationships. Staff roles list their permissions; a `conditional` permission is held only while its condition holds. |
| `firmRoles` | Roles held in the active firm (token `ws_roles`): `partner`, `accountant`, `assistant`, `reception`, `read-only`, each with its bundle. Not the platform `roles`. See [Firms](#firms). |
| `relationships` | `member`: an active member of the record's firm, with the bundle of each firm role. `contact`: a client's portal contact, with the rights the firm gave them. `owner`: the subject acting on their own data, holds every user permission. `delegate`: acts under a grant; each grant scope maps to one permission (`scopes`), and may revoke and use (`grant.use`, the token exchange) only the grant it acts under (`ownGrant`). The grant's tax years still apply. |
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
   present, `sub` = resource owner, a grant present; with an actor nothing else counts), `staff` (person, no actor, one
   candidate per staff role held, in catalogue order). The first candidate whose bundle holds the permission (plainly or
   conditionally) is used, so a staff member who owns the record acts as owner for user permissions. No candidate at all:
   `staff_role_required` for a staff permission asked by a person, `not_found` otherwise.
2. **No candidate holds the permission**: an in-person permission asked with an actor or by staff →
   `owner_in_person_required`; a staff permission asked by a person → `staff_role_required`; otherwise (and always for
   services) `permission_missing`. A delegate holds the permissions its grant scopes map to (`relationships.delegate.scopes`).
3. **Conditions** of the chosen candidate: delegate grant revoked (id in the context's revoked set) or ended
   (`now` ≥ `expiresAt`; no end means open) → `grant_expired`; resource tax year set and not in the grant years →
   `grant_year_mismatch`; staff session without `otp` or `mfa` in `amr` → `second_factor_required`; staff session whose token was not
   issued to a `staffClients` client (`azp`, today only `taxfiller-admin`) → `staff_client_required`; `breakGlass` without
   a ticket, or with a session opened for another user than the record's owner → `break_glass_required`; `ownGrant` (delegate `grant.revoke`, `grant.use`) on a grant other than its own (resource id ≠
   grant id) → `permission_missing`; `case.write`, `document.upload` or `filing.prepare` on a locked resource →
   `case_locked` (for every relationship, services included).
4. **Allow** with the relationship and bundle name (`owner`, `delegate`, the role name or the service name).
   `secondApprover` allows with `needsSecondApprover: true`; the caller runs the approval workflow.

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

The `ws` and `ws_roles` claims are issued by identity-service from AX04; until then no token has them and every firm
record answers `not_found`.

## Decision test vectors

[vectors.yaml](vectors.yaml) holds the cases every implementation runs; plain YAML (no anchors, no tags, times as quoted
ISO-8601 strings, grant scopes quoted), so any YAML 1.1 or 1.2 loader reads it the same. Synthetic ids only.

| Key | Shape |
| --- | --- |
| `version` | `1` |
| `context` | Defaults for every case: `now` (ISO-8601 instant), `revokedGrants` (grant ids), `inactiveMembers` (subs), `restrictedClients` (client id → subs), `portalAccess` (contact sub → client id → permission keys). |
| `subjects` | Map of name → subject. With `service: <serviceSets key>` it is a service token. Otherwise a person: `sub`, `actor` (optional, `act.sub`), `roles` (role names), `ws` and `wsRoles` (optional: active firm and firm roles), `grant` (optional: `id`, `scopes`, `taxYears`, `expiresAt` optional), `amr`, `azp` (optional), `breakGlassTicket` and `breakGlassSubject` (optional: the support ticket of an open break-glass session and the user it was opened for). |
| `resources` | Map of name → `type`, `id`, `owner` (absent: platform record), `taxYear` (optional), `locked` (default false), `firm` and `client` (optional: a firm record). |
| `cases` | List of `name` (unique), `subject` and `resource` (names from the maps above), `permission` (catalogue key), `context` (optional; each field it names replaces the default), `expect`: `{decision: allow, relationship: owner\|delegate\|staff\|service, bundle, needsSecondApprover (default false)}` or `{decision: deny, reason: <denyReasons key>}`. |

Unknown keys are an error. The Kotlin runner (`PolicyVectorsTest`) also fails when the file stops covering every deny
reason except the workflow ones, every relationship, every firm role, every in-person permission asked with an actor, a locked case, a second-approver allow and
every service set; add a case when the catalogue grows.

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
