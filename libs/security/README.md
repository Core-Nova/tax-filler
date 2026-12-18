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
- `WorkspaceClaims` (AC03): `claimed(principal)` reads `ws` as a workspace id; `verified(principal, membership)` keeps it only
  when the service's own `WorkspaceMembership` confirms the acting person (`act.sub`, else `sub`). `ws` is a claim, never
  proof: no service widens access on it without that check (or the decision function's firm rules).
  `authz/Subjects.ofVerified(principal, membership)` (AC04) builds the decision subject with a `ws` without `ws_roles`
  (own or custodian workspace) kept only when `verified` confirms it; a firm `ws` is left to the firm rules.
- `TokenClaims` is the one parser of the `act`, `roles`, `scope` and `tax_years` claims; `TokenVerifier` and
  identity-service (Spring `Jwt`) both use it. Unknown role names are dropped.
- `authz/PolicyDecider` decides one request: `decide(subject, permission, resource, context)` gives
  `Decision.Allow(relationship, bundle, needsSecondApprover)` or `Decision.Deny(reason)` (the generated `DenyReason`).
  `CataloguePolicyDecider` is the one implementation: pure Kotlin over the generated catalogue, no Spring, time from
  `DecisionContext.clock`, revoked grants passed in. Inputs: `Subject.Person` (`sub`, `act.sub`, roles, grant id, scopes,
  years and end, `amr`, `azp`, break-glass ticket) or `Subject.Service` (service-set name); `Resource` (type, id,
  owner, tax year, locked). Order and rules: [permission catalogue, "Decision function"](../../contracts/permissions/README.md#decision-function).
  `needsSecondApprover` is not enforced here: the caller runs the approval workflow.
- `authz/Subjects.of(principal)` (PV06) turns a verified token into the decision subject. `Principal` carries `amr`, `azp`,
  `grantExpiresAt` (claim `grant_exp`) and `countries` (claim `countries`, upper-cased), both issued by identity-service's
  token exchange since PV10. Missing `amr` is no second factor; missing `grant_exp` is an open grant; missing `countries`
  is the default `Grant.DEFAULT_COUNTRIES` (`BG`; a record of another `country` is `grant_country_mismatch`, AC04);
  `tier` is the acting person's tier (claim `tier`, `act.tier` on an exchanged token; AC04 condition `tierAccountant`); an actor without `delegation_id` has no
  grant (decision: `not_found`). A client token (`sub` = `azp`, no roles, no actor) whose client id is a catalogue service
  set's `clientId` is a `Subject.Service`; none is registered yet. `RevokedGrants` (PV11, `authz/RevokedGrants.kt`, moved
  here from libs/web) is the source of `DecisionContext.revokedGrantIds`: identity-service reads its own table, filing- and
  submission-service a libs/messaging `RevokedGrantCache` fed by `identity.grant.revoked.v1`. `Principal.mayAct` and `isOwnerInPerson` are gone: decide with the decider.
- `authz/Requires.kt`: the Spring-free `@Requires("case.write", resource = "case")` (all listed permissions needed;
  `resource` is `platform` by default, `self` for the caller's own data, or a type the service's `ResourceOwnerLoader`
  loads from the path variable `idParam`), `@NoPermission(reason)` for endpoints without stored user data,
  `@DecidedInService("<permission>", reason = ...)` for endpoints whose service decides with `PermissionGuard` (the
  record comes from another service, or a list is filtered; not enforced at runtime, compared with the contract by
  `pnpm contracts:check`), and `@AuthorizedRecord` for the parameter that receives the loaded record. Enforced by [libs/web](../web/README.md).
- Decision records (PV08, [contracts/events/audit.md](../../contracts/events/audit.md)): `DecisionRecords.of(input, meta)`
  builds the `audit.decision.v1` payload (`DecisionRecord`, `toJson`; resource id only when a UUID), `DecisionSampling`
  keeps owners' own allows by rate (reads 0.0, writes 1.0 by default), `DecisionRecorder` writes a record (throws when it
  cannot), `DecisionMetrics` counts outcomes, and `DecisionAudit` ties them together with the fail-closed rule
  (`failsClosed`: staff and delegates). Spring-free; libs/web calls it from `PermissionGuard`, libs/messaging implements
  the recorder on the outbox. `DecisionRecordsTest` runs `contracts/permissions/decision-records.yaml`.
- Tests: `PolicyVectorsTest` runs the shared vectors `contracts/permissions/vectors.yaml` (the test task passes the
  folder as `permissions.dir`; read with SnakeYAML) and checks they cover every deny reason, relationship, in-person
  permission with an actor and service set; `PolicyPropertiesTest` (Kotest property, fixed seed) checks the invariants.
- `envelope/` (AC09, envelope encryption, Spring-free): `KeyRing` (key-encryption keys by id from `kid:base64key,...`,
  the active one; a colon-free id, so `dek:1` never names one), `DataKeyWrapper` (random 256-bit data keys, wrapped with
  the active KEK, associated data `dek|<owner>`; `needsRewrap` after a rotation), `AesGcm` (`iv | ciphertext | tag`) and
  `TtlCache` (bounded, time to live, for unwrapped keys). Used by filing-service's per-taxpayer data keys; tests
  `EnvelopeTest`. Never logs a key.
- `rotation/` (P07, Spring-free): `ResealSource` (one kind of sealed row: `due` rows not on the active key after a cursor,
  `reseal` one with compare-and-set giving `ResealOutcome` `RESEALED`/`CHANGED`/`UNREADABLE`, `usage` rows per key id),
  `KeyRotationJob` (a batch per source per `tick`, its own cursor per source, `resealAll` for tests and manual runs,
  `report` logging `sealed rows by key id` and handing `KeyUsage` to a `KeyUsageSink`). The SQL stays in the services
  (conversation, compliance, notification, identity). Ids and counts only. Test `KeyRotationJobTest`.
- Service-to-service calls (P06, [contracts README](../../contracts/README.md#service-to-service-calls-p06)):
  `Principal.audience` (claim `aud`) and `isClientToken` (a client-credentials token: `sub` = `azp`, no actor, roles, grant,
  session or `ws`); `Scopes.SERVICE_AUDIENCES` (each service scope's one target, which identity-service puts in `aud`);
  `TokenVerifier(..., serviceAudience)` also accepts the service's own name as `aud`. `authz/ServiceCall.kt`: the
  Spring-free `@ServiceCall(scope, people)` and `ServiceCalls.refusal` (enforced by libs/web, by identity-service through its
  own caller source). `service/ServiceTokens.kt`: `ClientCredentialsTokens` (one scope, cached until 30 s before expiry,
  concurrent callers share one request, `discard` after a 401) over a `TokenEndpoint` (`HttpTokenEndpoint`,
  `java.net.http`); `ServiceTokenUnavailableException` carries a code, never the token, the secret or the answer body.
  Test fixtures: `TestTokens.service(client, scopes, target)` is shaped like identity's machine token, `verifier(serviceAudience)`.
  Tests: `ServiceCallsTest`, `ServiceTokensTest`.
- Configuration is read by the services: `taxfiller.security.jwks-uri` (`IDENTITY_JWKS_URI`),
  `issuer` (`IDENTITY_ISSUER`), `audience`.
- Related: [identity-service](../../services/identity-service/README.md), [libs/web](../web/README.md).
