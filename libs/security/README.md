# libs/security

Verifies access tokens issued by identity-service (RS256 only; issuer, audience and expiry enforced) and
turns them into a `Principal`. Rule everywhere: authorize on token `sub`, audit on `act`.

- Build and test: `.\gradlew.bat :libs:security:build`
- Test fixtures (`java-test-fixtures`): `TestTokens` signs tokens for service tests; services use
  `testImplementation(testFixtures(project(":libs:security")))`.
- Source: `src/main/kotlin/bg/taxfiller/security`
- Configuration is read by the services: `taxfiller.security.jwks-uri` (`IDENTITY_JWKS_URI`),
  `issuer` (`IDENTITY_ISSUER`), `audience`.
- Related: [identity-service](../../services/identity-service/README.md), [libs/web](../web/README.md).
