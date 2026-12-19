# Service configuration schema (F02)

Each service declares the environment variables it takes in `services/<name>/config.schema.yaml`: the property the
variable sets, its type (`string`, `int`, `boolean`, `duration`, `url`, `list`), its default, and whether it is a
secret. `pnpm config:check` (`scripts/config-schema.mjs`, part of `pnpm lint`) compares the schema with everything
that reads or sets the variables and fails when they disagree:

| Compared with                                                                                                                               | Fails when                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main/resources/application.yml` (`${NAME:default}`)                                                                                    | a variable is read but not declared, declared but not read, or its property or default differs; a default is not of its type             |
| document-service's Python source (`src/docscan`, literal environment reads)                                                                 | a variable is read but not declared, declared but not read, its `reader` file is missing or lacks the name, or a literal default differs |
| `deploy/k8s/base/apps/<name>/deployment.yaml` (ConfigMap and `env`; document-service: every `.yaml` of the folder, so the scan workers too) | an undeclared variable is set; a secret is a plain value; a variable without a default is not set; a value is not of its type            |
| The overlays' patches of `<name>-config` (`deploy/k8s/overlays/*`)                                                                          | an undeclared variable is set; a value is not of its type                                                                                |
| The overlays' secret templates (`app-secrets.env.example`, `secrets.env.example`)                                                           | a Secret key the deployment reads is missing from an overlay's template (`# KEY=` counts: an optional key)                               |

Spring Boot's own properties set through relaxed binding (`SERVER_*`, `SPRING_*`, `MANAGEMENT_*`, `LOGGING_*`) need
no declaration. A variable that application.yml does not read but Spring binds by name (`TAXFILLER_FILING_NATSURL` for
`taxfiller.filing.nats-url`) is declared with `binding: relaxed`, and the check verifies the name is the property's
relaxed form. The overlays are generated (`scripts/k8s-gen-overlays.mjs`), so the check reads what `pnpm k8s:gen` wrote.

## Covered so far, and adding a service

filing, notification, tax-engine, submission, billing, insights, audit, identity, practice and conversation-service
have a schema. To add one: `node scripts/config-schema.mjs --scaffold <name>` prints a first schema from application.yml
(every variable a `string`, `secret` guessed from the name); save it as `services/<name>/config.schema.yaml`, set the
types and secrets, and run `pnpm config:check` until it passes. Still without one: work-service, admin-service and
compliance-service (F02a, work-service is being edited elsewhere). document-service (Python) has a schema too: the check
reads its `os.environ.get`, `os.getenv`, `os.environ[...]`, `e.get(...)`, `_env(...)` and `_int(...)` reads with a literal
name (or a `NAME_ENV = "X"` constant of the same file) in `src/docscan`, and every key is `binding: env` with a `reader`
file (relative to `src/`) that must contain the name. A default that is computed in code (`str(20 * MB)`) is not compared.
Variables of its manifests that another one expands as `$(NAME)` (`DB_PASSWORD`) are helpers, not configuration. The sample
generator `src/docscan_bg` (`DOCSCAN_FONT`) is a developer tool and not scanned.

An optional key (`optional: true`) of a Secret the overlays do not generate (billing-service's `billing-payments`) needs no
template; every other Secret a deployment reads must be in `SECRET_TEMPLATES`.

Not covered yet: properties with defaults in Kotlin only (`@Value("\${...:default}")`, `@ConfigurationProperties`
defaults) when application.yml does not name them, `docker-compose.yml`, and the BFF's `config/` (zod).
