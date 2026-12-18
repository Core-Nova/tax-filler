# ADR 0004: Server stubs generated from the contracts

- **Status:** Accepted
- **Date:** 2026-12-19
- **Deciders:** project owner
- **Design doc:** to-do C17 ("Code generation for Kotlin server stubs and clients from the OpenAPI files, wired into
  the build"); builds on F02 (typed clients, [libs/contract-clients](../../libs/contract-clients/README.md))

## Context

The OpenAPI files under `contracts/openapi` are the source of truth for every HTTP API. F02 already generates the
Kotlin **clients** of the service-to-service hops (data classes, one interface per called operation, a `RestClient`
implementation) with an in-repo Node script, commits the output and fails `pnpm contracts:check` on drift. The
**server** side was hand-written: each controller declares its route and its own response classes, and only tests
compare them with the contract (`ServedContractTest`: operations, query names, top-level property names). A field
renamed in a controller's DTO, or a parameter bound under another name, is found late or not at all.

## Decision

1. **Same generator family, same rules as the clients.** `scripts/contract-servers.mjs` (rendering in
   `scripts/lib/kotlin-server.mjs`, schema mapping shared with the clients in `scripts/lib/kotlin-model.mjs`) writes
   committed Kotlin to a new library, [libs/contract-servers](../../libs/contract-servers/README.md).
   `pnpm contracts:servers` regenerates (`pnpm contracts:clients` runs both, since the stubs reuse the clients'
   classes); `pnpm contracts:check` regenerates in memory and fails on a missing, changed or stale file. No
   openapi-generator plugin: nothing in the design notes asks for one, the client generator already handles the
   contracts' dialect (3.1 nullability, open enums as strings, decimal money), and a Gradle plugin would need its
   own templates to reach the same types.
2. **Scope: every contract of a Kotlin service** (the list `KOTLIN_SOURCES` of `scripts/contract-permissions.mjs`,
   11 contracts), every operation under `/v1`. Left out and listed at the top of each generated file: paths outside
   `/v1` (actuator, `/version`, identity's login and OAuth pages: framework or `@Unversioned`), bodies that are not
   JSON (PDF, CSV, Markdown, `message/rfc822`) and cookie parameters.
3. **One interface per operation**, `<OperationId>Endpoint`, following the clients' grouping (`<OperationId>Api`):
   a controller implements exactly the operations it serves, however the service groups them. The interface carries
   the Spring Web mapping without the `/v1` prefix (libs/web `ApiVersionConfigurer` adds it), `@PathVariable`,
   `@RequestParam`, `@RequestHeader` and `@RequestBody` with the contract's names and required flags,
   `@DateTimeFormat(iso = DATE)` on date parameters, and `@ResponseStatus` when the one success code is not 200.
   An operation with response headers (ETag, Location, Deprecation) or more than one success code answers
   `ResponseEntity<T>`.
4. **The data classes are the clients'.** The stubs live in the client package of the contract
   (`bg.taxfiller.contracts.<contract>`). A class libs/contract-clients already generates is reused (the generator
   checks that both would render it identically); only the classes no hop reaches are written into
   libs/contract-servers, in the same package, so an import never changes when a new hop moves a class over.
5. **Where it lives:** one library, `libs/contract-servers`, depending on `libs/contract-clients` as `api`
   (spring-web and the Jackson annotations come with it); `spring-context` (for `@DateTimeFormat`) is `compileOnly`.
   Services depend on it like any lib, so the module rule (services depend on libs, never on each other) holds.
   `.\gradlew.bat :libs:contract-servers:check` compiles, ktlints and detekts the generated code (no exclusion) and
   runs `GeneratedServersTest`, which serves a controller that declares nothing itself through MockMvc. CI picks the
   module up from its `project()` edges (`scripts/ci-affected.mjs`), with nothing hand-listed.
6. **A controller that implements an endpoint keeps its own mapping annotation**, identical to the interface's.
   The permission matrix (`scripts/kotlin-endpoints.mjs`), the call-map check and the audit-coverage check read
   routes from the controller's source text; teaching them to follow `implements` is a separate change. Spring uses
   the controller's annotation; the parameter bindings come from the interface. `pnpm contracts:check` fails when a
   file that imports an `...Endpoint` does not declare that endpoint's verb and path, so the two cannot drift.

## Pilot: tax-engine

`PackController` (`getPackHeader`) and `PackUiController` (`getPackUi`) implement `GetPackHeaderEndpoint` and
`GetPackUiEndpoint` and answer the generated `PackHeader` and `PackUi` (mapped field for field from the service's own
response classes in `mapper/PackContractMapper`, so the JSON is unchanged). Routes, `@NoPermission`, status codes and
problem answers are unchanged; the unused `principal: Principal` parameter is gone (the bearer filter answers 401
without a token, as before). `ServedContractTest`, `PackHeaderTest`, `PackUiTest` and the rest of tax-engine's tests
pass unchanged.

Gaps found (kept as they are, not bent):

- **`Principal` and other resolved arguments.** Most controllers take `principal: Principal` (libs/web
  `PrincipalArgumentResolver`) or an `@AuthorizedRecord`; a contract has no such parameter, so an overriding method
  cannot add it. Candidates: an optional generator flag that appends `principal: Principal` to operations with a
  security requirement (libs/contract-servers would then depend on libs/security), or a request-scoped accessor.
- **Own response and request classes.** Controllers answer service DTOs (`DeadlinesResponse`, `RulePackResponse`
  with `@JsonUnwrapped`, `@JsonInclude(NON_NULL)` classes). Adopting means a mapper to the generated class, and a
  generated class writes `null` for an absent optional field where a `NON_NULL` DTO leaves it out: such endpoints
  (`getPackDetails`, `documentFields`) need `@JsonInclude` support in the generator first.
- **Request bodies bound to engine models** (`EstimateInput`, `NextRequest`, `CaseInput`): the generated class must
  then be mapped to the model, and Bean Validation annotations of the hand-written class are lost; not done here.
- **Deprecated aliases** (`/v1/{year}/...`, `LegacyYearController`): the contract declares `Deprecation`/`Sunset`
  headers, so the endpoint answers `ResponseEntity<T>`, while the controller returns the body and
  `@DeprecatedEndpoint` adds the headers.
- **Staff endpoints** (`PackAdminController`) use the principal for the decision records.
- **Optional bodies:** the contract's `requestBody.required` decides `@RequestBody(required = false)`; three
  operations omit `required` although their controllers require the body. Fix the contracts before adopting them.

## Consequences

- A contract change shows up as a compile error in every controller that implements the changed operation, not
  only as a failing contract test.
- 526 endpoint interfaces in 11 files and 494 data classes are committed (about 1 MB of classes on a service's class
  path, every contract's, whether the service serves it or not). Acceptable for now; see the alternatives.
- The pilot controllers still repeat the mapping annotation until the source scanners understand interfaces.
- Errors stay the services' problem answers (exceptions handled by libs/web); the stubs declare no error types.

## Follow-up (one to-do each)

| Service              | What adopting takes                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| tax-engine (rest)    | `Principal` gap for the interview, documents, computation, deadlines and registry endpoints; `@JsonInclude` for details and fields; models for bodies |
| audit-service        | 1 controller; principal on both endpoints; `verifyAuditChain` binds the day as `String` today (the contract says `date`)                              |
| billing-service      | 11 controllers, 44 principal parameters, 29 `ResponseEntity` (ETag): principal gap; the ETag operations already answer `ResponseEntity<T>`            |
| compliance-service   | 4 controllers, 23 principal parameters, 26 `ResponseEntity`: as billing                                                                               |
| conversation-service | 15 controllers, 65 principal parameters, 49 `ResponseEntity`; `message/rfc822` upload stays hand-written                                              |
| filing-service       | 13 controllers, 75 principal parameters, 9 `@AuthorizedRecord`: needs a way to pass the authorized record                                             |
| identity-service     | 32 controllers on Spring Security (no `Principal` of libs/web); the login and OAuth pages are outside `/v1` and not generated                         |
| insights-service     | 2 controllers, 19 principal parameters; the CSV export stays hand-written                                                                             |
| practice-service     | 19 controllers, 115 principal parameters, 85 `ResponseEntity`                                                                                         |
| submission-service   | 3 controllers, 18 principal parameters; the PDF download stays hand-written; `prepareReturn` has two success codes (`ResponseEntity`)                 |
| work-service         | 22 controllers, 141 principal parameters, 88 `ResponseEntity`                                                                                         |
| scripts              | `kotlin-endpoints.mjs` (and the call-map and audit-coverage checks) read the route of a controller method from the `...Endpoint` it implements        |

## Alternatives considered

- **openapi-generator's Gradle plugin (`kotlin-spring`, `interfaceOnly`).** Mature, but a second type mapping beside
  the clients' (it would make `Double` of `number`, `OffsetDateTime` of `date-time` and enums of open lists without
  custom templates), output in `build/` that reviews do not see, and a plugin in buildSrc for every library. Rejected.
- **Stubs in libs/contract-clients.** One library, but every caller would get every server's interfaces and the
  clients' scope (only the hops) would blur. Rejected.
- **One Gradle module or feature variant per contract** (`libs/contract-servers:taxengine`, or capabilities of one
  module). Each service would carry only its own stubs; costs a module per contract or capability wiring in every
  build file. Worth it if the class-path size starts to matter; the generator already writes one package per contract,
  so the split is mechanical.
- **One interface per tag or per controller.** Fewer types, but tags do not match how services split controllers
  (tax-engine's `interview` tag spans five controllers), and implementing a whole tag forces one controller to serve
  all of it. Rejected.
- **Stubs in a `...server` sub-package with their own data classes.** Avoids the split package, but a server and its
  callers would have two classes for one schema, which is what C17 is meant to prevent. Rejected.
