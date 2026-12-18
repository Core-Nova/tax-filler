# **name**

TODO: what this service does, in two sentences. Made from [templates/spring-service](../../templates/README.md)
(C18); the example record (`Note`) shows the layers and is meant to be replaced. Rules: [SKILL.md](SKILL.md).

## Run on macOS, Linux or Windows

Port ****port****. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `__snake__`, NATS).
Every command runs from the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                            | Command                                                                     |
| ------------------------------- | --------------------------------------------------------------------------- |
| Tests, ktlint, detekt, ArchUnit | `./gradlew :services:__name__:check`                                        |
| Run it from Gradle              | `./gradlew :services:__name__:bootRun` (PostgreSQL, NATS, identity on 8081) |
| Container image                 | `docker build -f services/__name__/Dockerfile -t taxfiller/__name__:dev .`  |

The slice test (`NoteControllerTest`) needs no database: libs/web's filters and `@Requires` with the real decision
function, and the service over an in-memory repository.

## Endpoints

All under `/v1` (libs/web), a bearer token from identity-service on each.

| Endpoint                           | Permission                 | Notes                                   |
| ---------------------------------- | -------------------------- | --------------------------------------- |
| `GET /v1/__short__/me/notes`       | `account.manage` on `self` | the caller's notes, newest first        |
| `POST /v1/__short__/me/notes`      | `account.manage` on `self` | `{label}`, 1 to 200 characters          |
| `GET /v1/__short__/me/notes/count` | `account.manage` on `self` | flag `__snake__.note_count`; off is 404 |

Health and metrics without a token: `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`,
`/actuator/prometheus`; `GET /version` (libs/web).

## Configuration

Every variable is in [config.schema.yaml](config.schema.yaml), checked by `pnpm config:check`
([configuration](../../docs/engineering/configuration.md)).

| Variable                                                      | Default                                                                      | Meaning                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------- |
| `__NAME___DB_URL`, `__NAME___DB_USER`, `__NAME___DB_PASSWORD` | `jdbc:postgresql://localhost:5432/__snake__`, `__snake___svc`, `dev-service` | Database                            |
| `IDENTITY_JWKS_URI`, `IDENTITY_ISSUER`                        | `http://localhost:8081/oauth2/jwks`, `http://localhost:8081`                 | Token verification                  |
| `NATS_URL`                                                    | `nats://localhost:4222`                                                      | The outbox relay (decision records) |
| `__NAME___OUTBOX_RELAY_ENABLED`                               | `true`                                                                       | Publish the outbox                  |
| `__NAME___FLAGS_ENABLED`, `TAXFILLER_ENVIRONMENT`             | empty, `local`                                                               | Flags on for everyone here          |

Logging: libs/web's `taxfiller-logback.xml` (request id, `[traceId,spanId]`, redaction). Tracing: off unless an OTLP
endpoint is set ([tracing](../../docs/engineering/tracing.md)).
