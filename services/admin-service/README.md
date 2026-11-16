# admin-service

Owns the feature flag store and the usage counters of the admin panel. Flags are defined in
[flags/registry.yaml](../../flags/README.md); this service holds the overrides and targeting per
environment, keeps a history of every change and serves a snapshot that other services read
through OpenFeature ([libs/flags](../../libs/flags/README.md)). Contract and rules for agents:
[SKILL.md](SKILL.md).

Port 8087, database `admin` (role `admin_svc`, created by `infra/postgres/init`; on a machine whose
PostgreSQL volume already exists, create the role and database by hand, as the init script does).

## What is in it

```
src/main/kotlin/bg/taxfiller/admin/
  controller/  SnapshotController (GET /flags/snapshot), AdminFlagController (/admin/flags)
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

| Call | Who | What |
| --- | --- | --- |
| `GET /flags/snapshot?environment=` | a service token with scope `flags:read` | definitions, overrides and `revision` of every registry flag |
| `GET /admin/flags?environment=` | role ADMIN | the same plus the value an anonymous caller gets now and who changed it last |
| `PUT /admin/flags/{key}?environment=` | role ADMIN | replaces the rule (`everyone`, `percentage`, `allowList`, `roles`, `variant`); unknown key is 404, a rule that makes no sense is 400 |
| `GET /admin/flags/{key}/history?environment=` | role ADMIN | newest first: who (`act`, else `sub`), when, old rule, new rule |
| `GET /admin/flags/{key}/evaluate?subject=&roles=` | role ADMIN | dry run with the shared evaluator |

| `GET /usage/summary` | role ANALYST or ADMIN | totals per metric for `today`, `7d`, `30d` (Europe/Sofia days) |
| `GET /usage/daily?from=&to=[&taxYear=]` | ANALYST or ADMIN | every day of the range (at most 366) with every metric |
| `GET /usage/funnel?from=&to=[&taxYear=]` | ANALYST or ADMIN | `{steps:[{step,count}]}`: signups, verified, first_answers, documents_started, review_opened, prepared |

With `taxYear`, metrics that carry a year are limited to it; metrics without a year (signups, scans, emails) stay.
Counters come from events ([contract](../../contracts/events/usage.md)): counts only, same event id counts once.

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
