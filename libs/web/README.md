# libs/web

Spring web building blocks for services: a request-id filter (id in the log context and the response),
a bearer-token filter that requires a valid token on every non-public path and exposes the caller,
problem-details errors (RFC 9457, stable machine-readable `code`), and a log redactor that masks
personal numbers, IBANs, emails and bearer tokens. Wired by `WebAutoConfiguration`.

- Build and test: `.\gradlew.bat :libs:web:build`
- Source: `src/main/kotlin/bg/taxfiller/web`
- Depends on [libs/security](../security/README.md); no configuration of its own.
