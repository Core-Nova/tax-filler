# templates

Starting points copied by scripts, never built in place: nothing here is in `settings.gradle.kts`, so the normal build,
the linters of the Gradle modules and CI ignore it. How to use them: [Adding a service](../docs/engineering/new-service.md).

## spring-service (C18)

A minimal Kotlin Spring Boot service, copied by `node scripts/new-service.mjs <name> [--port <n>]` to
`services/<name>` (its `k8s/` folder to `deploy/k8s/base/apps/<name>`).

| Part                                                        | What it shows                                                                                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build.gradle.kts`                                          | the `taxfiller.spring-service` convention plugin (libs/common, security, web, actuator, tracing), libs/messaging, libs/flags, JDBC, Flyway, the Prometheus registry |
| `src/main/kotlin/bg/taxfiller/__package__/`                 | one example record (`Note`) through `controller` → `service` → `repository`, with `entity`, `dto`, `model`, `mapper`, `config`, `event`                             |
| `controller/NoteController.kt`                              | `@Requires(..., resource = self)`: decided on the token `sub` by libs/web with `CataloguePolicyDecider`                                                             |
| `config/OutboxConfig.kt`                                    | every access decision recorded through the outbox (`OutboxDecisionRecorder`, `audit.decision.v1`) and published by the relay                                        |
| `config/FlagConfig.kt`, `model/FeatureFlags.kt`             | the flag client (libs/flags, OpenFeature); `GET .../notes/count` is behind `__snake__.note_count` and answers 404 while it is off                                   |
| `src/main/resources/application.yml`                        | health with liveness and readiness probes, info and `prometheus` exposed, histogram buckets, the public paths, the libs/web logging (`logback-spring.xml`)          |
| `src/main/resources/db/migration/V1____snake__.sql`         | the first Flyway migration: the example table under forced row-level security on `app.owner_id`, and `outbox_event`                                                 |
| `config.schema.yaml`                                        | every environment variable ([configuration](../docs/engineering/configuration.md))                                                                                  |
| `Dockerfile`                                                | the two-stage image of the other services (build context: the repository root, user 10001)                                                                          |
| `src/test/.../ArchitectureTest.kt`, `NoteControllerTest.kt` | the layer and endpoint-access rules (libs/testing); a web slice with the real filters, decision function and recorder, no database                                  |
| `k8s/`                                                      | ConfigMap, Deployment (probes, non-root, read-only root file system, graceful shutdown) and Service                                                                 |
| `README.template.md`, `SKILL.template.md`                   | skeletons of the service's README.md and SKILL.md (renamed on copy, so the docs check does not ask for links to the template's own)                                 |

### Placeholders

Replaced in file names and contents. For `case-notes-service` on port 8097:

| Placeholder   | Value                | Used for                                        |
| ------------- | -------------------- | ----------------------------------------------- |
| `__name__`    | `case-notes-service` | folder, `spring.application.name`, image, k8s   |
| `__Name__`    | `CaseNotes`          | class names (`CaseNotesApplication`)            |
| `__package__` | `casenotes`          | `bg.taxfiller.casenotes`                        |
| `__short__`   | `case-notes`         | property prefix `taxfiller.case-notes`, paths   |
| `__snake__`   | `case_notes`         | database, role `case_notes_svc`, flag keys      |
| `__NAME__`    | `CASE_NOTES`         | environment variables (`CASE_NOTES_DB_URL`)     |
| `__port__`    | `8097`               | server port (default: highest service port + 1) |

The script refuses a placeholder it does not know, so a new one is added to `scripts/new-service.mjs` first. Tests:
`node --test scripts/new-service.test.mjs` (renders the real template and checks nothing is left over).

Change the template like any service: after an edit, generate a scratch service in a throwaway worktree and run its
`check` (see [Adding a service](../docs/engineering/new-service.md#changing-the-template)).
