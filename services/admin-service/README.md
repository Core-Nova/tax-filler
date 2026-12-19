# admin-service

Owns the feature flag store, the usage counters, the help articles and the support inbox (OP08, flag
`support.help_center`) of the admin panel. Flags are defined in
[flags/registry.yaml](../../flags/README.md); this service holds the overrides and targeting per
environment, keeps a history of every change and serves a snapshot that other services read
through OpenFeature ([libs/flags](../../libs/flags/README.md)). Contract and rules for agents:
[SKILL.md](SKILL.md).

Port 8087, database `admin` (role `admin_svc`, created by `infra/postgres/init`; on a machine whose
PostgreSQL volume already exists, create the role and database by hand, as the init script does).

## Run on macOS, Linux or Windows

Port **8087**. Needs JDK 21 and, from the repository root, `pnpm infra:up` (PostgreSQL database `admin`, NATS). Every command runs from
the repository root; write `./gradlew` on macOS and Linux, `.\gradlew.bat` on Windows.

| Goal                                | Command                                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Run it with everything else (way A) | `pnpm dev:stack`, or `pnpm dev:stack -- --only admin` for this service alone                                                                 |
| Run it from Gradle                  | `./gradlew :services:admin-service:bootRun`                                                                                                  |
| Tests, ktlint, detekt, ArchUnit     | `./gradlew :services:admin-service:check` (needs `pnpm infra:up`)                                                                            |
| Container image (way B)             | `docker build -f services/admin-service/Dockerfile -t taxfiller/admin-service:dev .`; on Windows `pnpm vm docker-build-all.sh admin-service` |
| Kubernetes (way C)                  | part of `pnpm k8s:up`; see the [root README](../../README.md#kubernetes-way-c-k3s-on-the-linux-host)                                         |

Set-up of the tools and the data stores: [root README, Getting started](../../README.md#getting-started).

## What is in it

```
src/main/kotlin/bg/taxfiller/admin/
  controller/  SnapshotController (GET /v1/flags/snapshot), AdminFlagController (/admin/flags)
  service/     FlagRequestGate (who may call, which environment), FlagSnapshotService, FlagAdminService,
               FlagChangeCommands, FlagChangeRecorder (value and history in one transaction),
               FlagStateLoader, RuleValidator, FlagChangePublisher (interface)
  repository/  value and history reader/writer interfaces, JDBC implementations
  event/       NatsFlagChangePublisher (flags.changed on stream FLAGS), NoopFlagChangePublisher,
               UsageConsumerLifecycle (durable consumers `admin-service-usage-*`, hourly cleanup)
  (usage)      UsageEventMapper (payload to counts, ids dropped), UsageRecorder (event id + counts in one
               transaction), UsageEventHandler, UsageQueryService, UsageRequestGate, UsageController
  entity/ dto/ model/ mapper/ config/
```

## API

| Call                                              | Who                                     | What                                                                                                                                 |
| ------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/flags/snapshot?environment=`                | a service token for admin-service (`aud`) with scope `flags:read` (`@ServiceCall`, P06) | definitions, overrides and `revision` of every registry flag                                                                         |
| `GET /v1/admin/flags?environment=`                   | role ADMIN                              | the same plus the value an anonymous caller gets now and who changed it last                                                         |
| `PUT /v1/admin/flags/{key}?environment=`             | role ADMIN                              | replaces the rule (`everyone`, `percentage`, `allowList`, `roles`, `variant`); unknown key is 404, a rule that makes no sense is 400 |
| `GET /v1/admin/flags/{key}/history?environment=`     | role ADMIN                              | newest first: who (`act`, else `sub`), when, old rule, new rule                                                                      |
| `GET /v1/admin/flags/{key}/evaluate?subject=&roles=` | role ADMIN                              | dry run with the shared evaluator                                                                                                    |

| `GET /v1/usage/summary` | role ANALYST or ADMIN | totals per metric for `today`, `7d`, `30d` (Europe/Sofia days) |
| `GET /v1/usage/daily?from=&to=[&taxYear=]` | ANALYST or ADMIN | every day of the range (at most 366) with every metric |
| `GET /v1/usage/funnel?from=&to=[&taxYear=]` | ANALYST or ADMIN | `{steps:[{step,count}]}`: signups, verified, first_answers, documents_started, review_opened, prepared |

With `taxYear`, metrics that carry a year are limited to it; metrics without a year (signups, scans, emails) stay.
Counters come from events ([contract](../../contracts/events/usage.md)): counts only, same event id counts once.

**Product analytics (OP03).** The summary also carries `analytics` `{status, periods}`: page views, visitors and the top
10 route templates per period, read from the self-hosted Umami ([deploy/platform/umami](../../deploy/platform/umami/README.md))
by `client/UmamiAnalyticsClient` (the only class that knows Umami's API; its unconfirmed details are marked `[verify]`).
`status` is `off` unless `UMAMI_URL` and `UMAMI_WEBSITE_ID` are set **and** the flag `ops.product_analytics` is on (Umami
is then never called), `unavailable` when Umami does not answer (the counters still answer), else `available`. Settings:
`UMAMI_URL`, `UMAMI_WEBSITE_ID`, `UMAMI_USERNAME`, `UMAMI_PASSWORD` (a view-only Umami account), `UMAMI_TIMEOUT` (3s).

`environment` is `dev`, `staging` or `prod` and defaults to `ADMIN_ENVIRONMENT` (default `dev`). Rule
semantics are in [flags/README.md](../../flags/README.md). After a change the service publishes
`flags.changed` (flag key, environment, revision, no value) on stream `FLAGS`; readers also poll every 30 s.

The values table holds overrides only: a flag without a row uses its default from the registry, which
is read once at start (a malformed registry stops the service; a flag past `removeBy` is logged).

## Run and test

```
pnpm infra:up                                         # PostgreSQL, NATS
.\gradlew.bat :services:admin-service:bootRun
.\gradlew.bat :services:admin-service:test            # needs the PostgreSQL above
```

Settings (environment): `ADMIN_DB_URL`, `ADMIN_DB_USER`, `ADMIN_DB_PASSWORD`, `IDENTITY_JWKS_URI`,
`IDENTITY_ISSUER`, `NATS_URL`, `ADMIN_ENVIRONMENT`, `ADMIN_NATS_ENABLED` (default true).

Calling it by hand needs a token from identity-service: an ADMIN user for `/admin/**`. Nothing issues
the `flags:read` service token yet; readers take one from configuration (see the BFF README).
