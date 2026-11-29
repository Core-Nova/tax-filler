# Permission catalogue

[catalogue.yaml](catalogue.yaml) is the one list of what a caller may do on the platform, who holds each
permission and why a request is refused. Its shape is [catalogue.schema.json](catalogue.schema.json).
The [decision function](#decision-function) evaluates it, checked by shared [test vectors](#decision-test-vectors).
Every Kotlin service decides with it since PV06: endpoints declare `@Requires("<permission>")` (or
`@NoPermission(reason)`), enforced by [libs/web](../../libs/web/README.md); the BFF and document-service follow (PV07).

## What is in it

| Section | Meaning |
| --- | --- |
| `permissions` | `<resource>.<action>` keys with a one-line description, an `audience` (`user` or `staff`) and `inPerson`. An in-person permission is held only by the owner acting without a delegate (approve, submit, delete or export the account, create a grant, reveal personal identifiers). Services in `serviceSets` are not people and are exempt. |
| `conditions` | Closed list of extra checks a bundle may attach to one permission: `secondApprover`, `breakGlass` (support reads user data only in a recorded break-glass session, read only), `ownGrant`. |
| `roles` | Exactly the role names of `Role` in [libs/security](../../libs/security/README.md) `Principal.kt` (a Kotlin test fails when they differ). User roles grant nothing by themselves; their data access comes from the relationships. Staff roles list their permissions; a `conditional` permission is held only while its condition holds. |
| `relationships` | `owner`: the subject acting on their own data, holds every user permission. `delegate`: acts under a grant; each grant scope maps to one permission (`scopes`), and may revoke grants it holds. The grant's tax years still apply. |
| `serviceSets` | What a service may do with its own client token. No such client is registered in identity-service yet: `clientId` is the planned id (`taxfiller-<service>`) and `registered: false`. |
| `denyReasons` | Closed list of reason codes for a refused request, for the audit trail and logs. The client still gets 404 for a record it may not know about, 403 otherwise; it never sees the code. |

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
   `grant_year_mismatch`; staff session without `otp` or `mfa` in `amr` → `second_factor_required`; `breakGlass` without
   a ticket → `break_glass_required`; `ownGrant` (delegate `grant.revoke`) on a grant other than its own (resource id ≠
   grant id) → `permission_missing`; `case.write`, `document.upload` or `filing.prepare` on a locked resource →
   `case_locked` (for every relationship, services included).
4. **Allow** with the relationship and bundle name (`owner`, `delegate`, the role name or the service name).
   `secondApprover` allows with `needsSecondApprover: true`; the caller runs the approval workflow.

## Decision test vectors

[vectors.yaml](vectors.yaml) holds the cases every implementation runs; plain YAML (no anchors, no tags, times as quoted
ISO-8601 strings, grant scopes quoted), so any YAML 1.1 or 1.2 loader reads it the same. Synthetic ids only.

| Key | Shape |
| --- | --- |
| `version` | `1` |
| `context` | Defaults for every case: `now` (ISO-8601 instant), `revokedGrants` (grant ids). |
| `subjects` | Map of name → subject. With `service: <serviceSets key>` it is a service token. Otherwise a person: `sub`, `actor` (optional, `act.sub`), `roles` (role names), `grant` (optional: `id`, `scopes`, `taxYears`, `expiresAt` optional), `amr`, `azp` (optional), `breakGlassTicket` (optional). |
| `resources` | Map of name → `type`, `id`, `owner` (absent: platform record), `taxYear` (optional), `locked` (default false). |
| `cases` | List of `name` (unique), `subject` and `resource` (names from the maps above), `permission` (catalogue key), `context` (optional; each field it names replaces the default), `expect`: `{decision: allow, relationship: owner\|delegate\|staff\|service, bundle, needsSecondApprover (default false)}` or `{decision: deny, reason: <denyReasons key>}`. |

Unknown keys are an error. The Kotlin runner (`PolicyVectorsTest`) also fails when the file stops covering every deny
reason, every relationship, every in-person permission asked with an actor, a locked case, a second-approver allow and
every service set; add a case when the catalogue grows.

## Change rule

Adding a permission, role, condition or reason is additive. Renaming or removing one is a breaking change for
every service that checks it: do it in the same commit as the code that stops using it. A new role also
needs the identity-service migration for the role column (`AllowedRoles.SQL_CHECK` has the expression).

Back to [contracts](../README.md) · index of every document: [docs/README.md](../../docs/README.md).
