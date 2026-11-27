# libs/security

Verifies access tokens issued by identity-service (RS256 only; issuer, audience and expiry enforced) and
turns them into a `Principal`. Rule everywhere: authorize on token `sub`, audit on `act`.

- Build and test: `.\gradlew.bat :libs:security:build`
- Test fixtures (`java-test-fixtures`): `TestTokens` signs tokens for service tests; services use
  `testImplementation(testFixtures(project(":libs:security")))`.
- Source: `src/main/kotlin/bg/taxfiller/security`
- `authz/Catalogue.kt` is generated from the
  [permission catalogue](../../contracts/permissions/README.md) (`pnpm authz:gen`); do not edit it.
  `Role` is an alias of its `CatalogueRole`; `Roles` gives the lookups (`fromName`, `STAFF`, `hasStaffRole`), so no
  service keeps its own role list (PV03).
- `TokenClaims` is the one parser of the `act`, `roles`, `scope` and `tax_years` claims; `TokenVerifier` and
  identity-service (Spring `Jwt`) both use it. Unknown role names are dropped.
- `authz/PolicyDecider` decides one request: `decide(subject, permission, resource, context)` gives
  `Decision.Allow(relationship, bundle, needsSecondApprover)` or `Decision.Deny(reason)` (the generated `DenyReason`).
  `CataloguePolicyDecider` is the one implementation: pure Kotlin over the generated catalogue, no Spring, time from
  `DecisionContext.clock`, revoked grants passed in. Inputs: `Subject.Person` (`sub`, `act.sub`, roles, grant id, scopes,
  years and end, `amr`, `azp`, break-glass ticket) or `Subject.Service` (service-set name); `Resource` (type, id,
  owner, tax year, locked). Order and rules: [permission catalogue, "Decision function"](../../contracts/permissions/README.md#decision-function).
  `needsSecondApprover` is not enforced here: the caller runs the approval workflow. There is no `Subject.from(principal)`
  yet: `Principal` lacks `amr`, `azp` and the grant end (PV06). Not used by services yet.
- Tests: `PolicyVectorsTest` runs the shared vectors `contracts/permissions/vectors.yaml` (the test task passes the
  folder as `permissions.dir`; read with SnakeYAML) and checks they cover every deny reason, relationship, in-person
  permission with an actor and service set; `PolicyPropertiesTest` (Kotest property, fixed seed) checks the invariants.
- Configuration is read by the services: `taxfiller.security.jwks-uri` (`IDENTITY_JWKS_URI`),
  `issuer` (`IDENTITY_ISSUER`), `audience`.
- Related: [identity-service](../../services/identity-service/README.md), [libs/web](../web/README.md).
