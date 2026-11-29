# libs/web

Spring web building blocks for services: a request-id filter (id in the log context and the response),
a bearer-token filter that requires a valid token on every non-public path and exposes the caller,
problem-details errors (RFC 9457, stable machine-readable `code`), and a log redactor that masks
personal numbers, IBANs, emails and bearer tokens. Wired by `WebAutoConfiguration`.

- Build and test: `.\gradlew.bat :libs:web:build`
- Source: `src/main/kotlin/bg/taxfiller/web`
- Depends on [libs/security](../security/README.md); no configuration of its own.
- Authorization (PV06, `authz/`): `RequiresInterceptor` enforces `@Requires` on controller methods with the service's
  `PolicyDecider` bean (each service wires `CataloguePolicyDecider` in its config; without it an annotated endpoint fails
  closed with 500) through `PermissionGuard` (also used directly by service code). The caller comes from a
  `SubjectResolver` (default: the `Principal` of the bearer filter; identity-service resolves Spring Security's `Jwt`),
  the record from the service's one `ResourceOwnerLoader`. `not_found` is 404 with the loader's code, other reasons 403
  with the reason as `code`, both in the problem body; `AccessDeniedListener` beans hear every refusal (identity-service
  writes its `audit.admin` line). Tests: `RequiresTest`.
