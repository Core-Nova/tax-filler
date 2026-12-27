# Kotlin libraries

Shared Kotlin code. Libraries may depend on other libraries, never on services (`verifyModuleBoundaries`).
Every library uses the `taxfiller.kotlin-library` convention plugin in `buildSrc` (JDK 21, strict
compiler, JUnit 5, Kotest, ktlint, detekt).

| Library                                          | Purpose                                                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| [common](common/README.md)                       | `Money`: exact decimal amounts per currency                                                                                |
| [jurisdiction](jurisdiction/README.md)           | Country adapter interfaces (calculator, form filler, details, identifiers, filing channels) and the ServiceLoader registry |
| [messaging](messaging/README.md)                 | Event messages, idempotent handling, in-memory bus, NATS JetStream                                                         |
| [pdf](pdf/README.md)                             | PDF tools for printed forms: bundled Cyrillic fonts, page writer, money layout, document assembly, AcroForm filler (CY15)  |
| [contract-clients](contract-clients/README.md)   | Typed clients of the service-to-service hops, generated from the contracts and the call map (F02)                          |
| [contract-servers](contract-servers/README.md)   | Endpoint interfaces for the services, generated from the contracts; controllers implement them (C17)                       |
| [flags](flags/README.md)                         | Feature flags through OpenFeature: shared evaluation, registry, snapshot provider                                          |
| [records](records/README.md)                     | Firm record pattern: envelope, state machine, locks, history, merge patch, If-Match, idempotency, RLS                      |
| [service-catalogue](service-catalogue/README.md) | The services accounting firms sell, as data per country: read by practice-service and work-service (TX04)                  |
| [security](security/README.md)                   | Access-token verification and the `Principal`                                                                              |
| [testing](testing/README.md)                     | ArchUnit layered-architecture and endpoint-access helpers; served-API vs contract comparison (AX03)                        |
| [validation](validation/README.md)               | Checksums for Bulgarian identifiers, synthetic test identities                                                             |
| [web](web/README.md)                             | Request ids, bearer-token filter, problem-details errors, log redaction                                                    |

Build all: `.\gradlew.bat build`. Index of every document: [docs/README.md](../docs/README.md).
