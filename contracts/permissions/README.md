# Permission catalogue

[catalogue.yaml](catalogue.yaml) is the one list of what a caller may do on the platform, who holds each
permission and why a request is refused. Its shape is [catalogue.schema.json](catalogue.schema.json).
Today it describes; the services still decide with their own role and scope checks. Phase "Permissions and
versioning" moves them onto it (PV03 replaces the hand-written role lists with the generated code).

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

## Change rule

Adding a permission, role, condition or reason is additive. Renaming or removing one is a breaking change for
every service that checks it: do it in the same commit as the code that stops using it. A new role also
needs the identity-service migration for the role column (`AllowedRoles.SQL_CHECK` has the expression).

Back to [contracts](../README.md) · index of every document: [docs/README.md](../../docs/README.md).
