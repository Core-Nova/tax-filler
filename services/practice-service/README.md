# practice-service

The firm's client side (AX06): client groups and their lifecycle, entities, contacts with roles, pinned facts,
assignments and restricted-client access, the service catalogue, engagements and proposals with e-signature, powers of
attorney, the KEP register with expiry dates, intake forms and portal access, on the record pattern of
[libs/records](../../libs/records/README.md).
Contract: [openapi/practice.yaml](../../contracts/openapi/practice.yaml); rules and what is built:
[SKILL.md](SKILL.md).

An entity's `vatRegistered` is a simple flag for lists. Where VAT is computed or filed, the dated registration in
[accounting-service](../accounting-service/README.md) counts (TX09); nothing copies one into the other.

## Run, build, test

Port **8091**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `practice`, NATS). On
a PostgreSQL volume created before this service existed, create the database and role once with
`pnpm vm vm-service-db.sh practice`. Write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| What                                   | Command                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Run it with everything else            | `pnpm dev:stack`, or `pnpm dev:stack -- --only practice`                                                    |
| Run from Gradle                        | `./gradlew :services:practice-service:bootRun` (set `PRACTICE_FLAGS_ENABLED=firm.practice` to switch it on) |
| Build, tests, ktlint, detekt, ArchUnit | `./gradlew :services:practice-service:check` (needs `pnpm infra:up`: PostgreSQL)                            |
| Image (build context: repository root) | `docker build -f services/practice-service/Dockerfile -t taxfiller/practice-service:dev .`                  |

Tests use the local database `practice` (role `practice_svc`), each JVM in a throwaway schema; the NATS consumers and
the outbox relay are switched off and driven by the tests.

## Configuration

| Property / variable                                           | Default                                                                    | Meaning                                                                                                                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `PRACTICE_DB_URL`, `PRACTICE_DB_USER`, `PRACTICE_DB_PASSWORD` | `jdbc:postgresql://localhost:5432/practice`, `practice_svc`, `dev-service` | Database                                                                                                                                       |
| `NATS_URL`                                                    | `nats://localhost:4222`                                                    | JetStream (outbox relay, member consumers)                                                                                                     |
| `PRACTICE_CONSUMERS_ENABLED`                                  | `true`                                                                     | Consumers of `identity.member.joined.v1`, `.deactivated.v1`, `identity.firm.contact_joined.v1` and `compliance.aml.approved.v1` (the AML gate) |
| `PRACTICE_OUTBOX_RELAY_ENABLED`                               | `true`                                                                     | Publishes `practice.*` events and `audit.decision.v1` from the outbox                                                                          |
| `PRACTICE_FLAGS_ENABLED`                                      | empty                                                                      | Flags on for everyone here, e.g. `firm.practice` (default off: 404), `firm.aml_required` (wait for an approved AML file)                       |
| `PRACTICE_ESIGN_CALLBACK_SECRET`                              | empty (every callback refused)                                             | HMAC key of the e-signature callback (`X-Signature`); k8s secret `practice-esign`, key `CALLBACK_SECRET` (optional)                            |
| `PRACTICE_COUNTRY`                                            | `BG`                                                                       | Whose ready-made services are offered (libs/service-catalogue, TX04)                                                                           |
| `taxfiller.practice.consumer.*`                               | 14, 14, `Europe/Sofia`, 20 %                                               | V44 `[verify]`: days a private person has to withdraw, days to pay back, the calendar, the standard VAT rate by first year                     |
| `PRACTICE_IDENTITY_URL`                                       | `http://localhost:8081`                                                    | identity-service, asked for portal invitations with the member's token                                                                         |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                        | `http://localhost:8081/...`                                                | Token verification                                                                                                                             |

## Layout

`controller/` (one controller per record type, `RecordEndpoints`, `RequestProblems`), `service/` (query, command,
transition, bulk, the record loader, per-type rules, proposal send and signing, engagements from a signed proposal,
prospect activation, the registers and portal access), `repository/` (`JdbcRecordRepository` over the twelve record
tables, `JdbcSignatureRepository`),
`entity/`, `dto/` (the contract's `*Data` shapes and list parameters), `model/` (record kinds and state machines,
caller, ports), `mapper/`, `client/` (`SignatureProvider`, `SimpleSignatureProvider`), `event/` (outbox events, member
consumers, relay timer), `config/`. Migrations: `src/main/resources/db/migration/V1__practice.sql`,
`V2__services_engagements_proposals.sql`, `V3__poa_kep_intake_portal.sql`, `V5__crm_leads_related.sql` (leads and related people, AF39),
`V14__firm_legal_details.sql` and `V15__poa_approval.sql` (V45), `V16__consumer_contracts.sql` (V44), `V17__before_the_first_firm.sql` (V47).

## Deployment

`deploy/k8s/base/apps/practice-service/` holds a ConfigMap, Deployment and Service (port 8091). Not yet listed in
`deploy/k8s/base/apps/kustomization.yaml`: list it, add its overlay patches in `scripts/k8s-gen-overlays.mjs` and a
NetworkPolicy hop from the BFF, then `pnpm k8s:gen`, once the image is pushed.
