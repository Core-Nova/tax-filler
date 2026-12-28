# libs/testing

Test helpers shared by services. `assertArchitecture(ServiceType.<type>, basePackage)` (CE03) is what each service's
`ArchitectureTest` calls: the type is the folder's type in
[service-types.yaml](../../docs/engineering/service-types.yaml) (`REST_SERVICE`, `RULES_ENGINE`), and
`node scripts/check-layers.mjs` fails when a service asks for another type or for none. It runs
`assertLayeredArchitecture` (below, frozen) and then the direction rules of the type, with no baseline
(`architectureRulesFor`): a repository never imports a service or controller, a service never imports a
controller, and the packages directly under the base have no cycles (edges that start in `config`, the
wiring, or `event`, consumers calling a service, are ignored, as in the layer rules). A rules engine also keeps its `rules` module free of every layer package.

`assertLayeredArchitecture(basePackage)`: ArchUnit rules for
the layers in the [code guidelines](../../docs/engineering/code-guidelines.md) (controller, service,
repository; controllers never touch repositories or entities; entities and DTOs never call upwards;
services never see controllers). Layers are optional, so flat packages pass trivially.

The rules run in freeze mode: violations already recorded in the module's
`src/test/resources/archunit_store` are tolerated, new ones fail. Each service has an
`ArchitectureTest` that calls `assertArchitecture`.

`assertEveryEndpointDeclaresAccess(basePackage)` (PV06) fails when a controller method declares none of `@Requires`,
`@DecidedInService` and `@NoPermission` (matched by annotation name, no Spring or libs/security dependency); tax-engine and
notification-service run it.

`assertDependsOnlyOnJurisdictionApi(basePackage)` (CY03, rule `jurisdictionApiOnlyRule()`) fails when a production class
in `basePackage` depends on a country adapter package (`bg.taxfiller.jurisdictions..`); services reach countries only through
the interfaces of [libs/jurisdiction](../jurisdiction/README.md). Not frozen. tax-engine runs it.

`ServedContract.problems(servedJson, contractYaml, ignore)` (AX03) compares a service's served OpenAPI with its file
in `contracts/openapi` (`ServedContract.contractFile("filing")`): operations, query parameter names, request body
presence and the top-level property names of the JSON request and first 2xx response. Each service's
`ServedContractTest` gets the document from the springdoc bean (`OpenApiWebMvcResource.openapiJson`; springdoc is on
the test classpath only, through the `taxfiller.spring-service` convention) and passes `ignore` prefixes for what
springdoc cannot see, each with its reason. libs/web's `OpenApiDocsConfiguration` keeps the `Principal` and
`@AuthorizedRecord` parameters out of the document. document-service has the same comparison in Python
(`tests/served_contract.py`).

- Build and test: `.\gradlew.bat :libs:testing:build`
- Add it to a service test classpath: `testImplementation(project(":libs:testing"))` (the
  `taxfiller.spring-service` convention already does).
- Recreate a store (only when violations were fixed or the layout changed on purpose):
  `.\gradlew.bat :services:<name>:test -PfreezeArchitecture` after deleting the store directory.

## Connection budget (tests on the shared PostgreSQL)

Service tests run against the one local PostgreSQL (`pnpm infra:up`, `max_connections=400`), and every distinct Spring
test context keeps its own Hikari pool, alive as long as the context sits in Spring's context cache. With the defaults
(pool 10, cache 32) one test JVM could hold 320 connections and two parallel `check` runs exhausted the server
("remaining connection slots are reserved").

The `taxfiller.kotlin-library` convention (`buildSrc`, `tasks.withType<Test>`) therefore sets, as system properties of
every test JVM (they win over a service's `application.properties`; production configuration is unchanged):

| Property                                      | Value | Effect                                                                            |
| --------------------------------------------- | ----- | --------------------------------------------------------------------------------- |
| `spring.datasource.hikari.maximum-pool-size`  | 3     | at most 3 connections per context                                                 |
| `spring.datasource.hikari.minimum-idle`       | 0     | an idle context holds no open connection                                          |
| `spring.datasource.hikari.idle-timeout`       | 10000 | idle connections are closed after 10 seconds                                      |
| `spring.datasource.hikari.connection-timeout` | 30000 | a test waits for a free connection; a service gives up after 5 seconds (libs/web) |
| `spring.test.context.cache.maxSize`           | 8     | at most 8 contexts alive (least recently used is closed)                          |
| `maxParallelForks`                            | 1     | one test JVM per module                                                           |

Budget per test JVM: 8 contexts x 3 = 24 connections, plus the one short connection of `TestDatabase` (schema create and
drop) and Flyway, which uses the context's pool. Gradle runs one test JVM per module at a time, so a run holds at most
`--max-workers` x 24 connections (the default of 8 workers is at most about 190; use `--max-workers=4` beside another
session, about 100). Two parallel full runs on the defaults stay under 400 only when each uses 4 workers or fewer; keep
that in mind before raising any of the numbers. A test that needs another pool size sets it on its own
`@SpringBootTest(properties = ...)`.

Measure: `pnpm vm vm-pg-connections.sh [seconds] [interval]` prints `count(*)` of `pg_stat_activity` (read-only) every
interval and the peak; run it beside a Gradle run.
