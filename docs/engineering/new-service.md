# Adding a service

A new Kotlin service starts from the [Spring service template](../../templates/README.md) (C18), so it has the same
layers, security, health, metrics, logging, migrations and image as the others from its first commit. Before you add
one, read [design considerations](../../skills/design/design-considerations/SKILL.md): a new service is worth it only
when it owns data no other service should, and services never share a database or depend on each other.

## 1. Generate it

```
node scripts/new-service.mjs greeting-service            # port: highest server.port of services/* + 1
node scripts/new-service.mjs greeting-service --port 8099
```

The name is lower-case words joined by hyphens; `-service` at the end is dropped for the package, the property prefix,
the database and the environment variables (`bg.taxfiller.greeting`, `taxfiller.greeting`, database `greeting`,
`GREETING_DB_URL`). The script

- copies `templates/spring-service` to `services/<name>` and its `k8s/` folder to `deploy/k8s/base/apps/<name>`,
  replacing the placeholders in file names and contents (`README.template.md` and `SKILL.template.md` become
  `README.md` and `SKILL.md`);
- adds `"services:<name>"` to `settings.gradle.kts` after the last service;
- refuses a name that is taken or not kebab case, and prints the steps below with the service's own names filled in.

Then `./gradlew :services:<name>:check` (`.\gradlew.bat` on Windows) passes as it is: the tests need no database.

## 2. Make it yours

The example (`Note`, `GET/POST /v1/<short>/me/notes`, the flagged `.../count`) shows each layer once; replace it with
the service's own records. Keep the shape: [code guidelines](code-guidelines.md) section 1 for the packages, `@Requires`
on every endpoint, a forced RLS policy on every owned table (`app.owner_id` for a person's data, `app.firm_id` through
libs/records for a firm's), every decision through the outbox.

## 3. What the script leaves to you

It never edits generators, contracts or indexes; each of these has its own check that tells you when it is missing.

| Step               | Where                                                                                                                                                                                                                                      | Check                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Contract           | `contracts/openapi/<short>.yaml`, index in contracts/README.md, `contracts/permissions/endpoints.md`; a `ServedContractTest` and its line in `SERVED_CONTRACTS` of `scripts/ci-affected.mjs`                                               | `pnpm contracts:check`                |
| Permissions        | `contracts/permissions/catalogue.yaml`, then `pnpm authz:gen` (the template borrows `account.manage`)                                                                                                                                      | `pnpm authz:check`                    |
| Flags              | `flags/registry.yaml` (the template's `<snake>.note_count` is not there, so it stays off)                                                                                                                                                  | `pnpm flags:check`                    |
| Database           | `infra/postgres/init/01-service-databases.sh`, `deploy/k8s/base/data/postgres.yaml`, `deploy/k8s/base/data-cnpg/`                                                                                                                          | `pnpm infra:test`                     |
| Kubernetes         | `deploy/k8s/base/apps/kustomization.yaml`; ingress rule from the gateway and `monitoring` in `deploy/k8s/base/apps/policies`; `IMAGE_SERVICES` and `DEPLOYMENTS` in `scripts/k8s-gen-overlays.mjs`, then `pnpm k8s:gen`, `pnpm k8s:render` | `pnpm config:check`, `pnpm k8s:check` |
| Images and metrics | `scripts/docker-build-all.sh`; the service's `app` label in `deploy/platform/monitoring/monitors.yaml`                                                                                                                                     | `pnpm k8s:smoke`                      |
| Docs               | `services/<name>/README.md` and `SKILL.md` linked from [docs/README.md](../README.md), a row in services/README.md                                                                                                                         | `pnpm docs:check`                     |

CI needs no edit: `scripts/ci-affected.mjs` finds the module through `settings.gradle.kts`.

## Health, metrics and logs

- `/actuator/health/liveness` and `/readiness` are the Kubernetes probes; `/actuator/prometheus` is what
  `deploy/platform/monitoring/monitors.yaml` scrapes (histogram buckets on `http.server.requests` for the p95 panels).
  The three, `/actuator/info` and `/version` need no token; the gateway routes only `/v1`, and the NetworkPolicy must
  admit only the gateway and `monitoring` to the port.
- Logs go through libs/web's `taxfiller-logback.xml`: request id (`X-Request-Id`), `[traceId,spanId]`, redaction.
  Traces are off until an OTLP endpoint is set ([tracing](tracing.md)).

## Changing the template

The template is not a Gradle module, so nothing compiles it in place. After an edit, prove it in a throwaway worktree:

```
git worktree add --detach ../tpl-tree HEAD        # then copy your uncommitted templates/ and scripts/new-service.mjs in
cd ../tpl-tree && node scripts/new-service.mjs greeting-service && ./gradlew :services:greeting-service:check
cd - && git worktree remove --force ../tpl-tree
```

and run `node --test scripts/new-service.test.mjs`.
