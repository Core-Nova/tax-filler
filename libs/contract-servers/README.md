# libs/contract-servers

Kotlin server stubs (C17), **generated** from [contracts/openapi](../../contracts/README.md) for every contract of a
Kotlin service. Do not edit `src/main`: change the contract and run `pnpm contracts:servers` (or
`pnpm contracts:clients`, which regenerates the clients and then the stubs). `pnpm contracts:check` (part of
`pnpm lint`) regenerates in memory and fails when a committed file is missing, out of date or stale, and when a
controller that implements an endpoint declares another route. Why it is built this way, the gaps and the follow-up
per service: [ADR 0004](../../docs/adr/0004-generated-server-stubs.md).

## What is generated

One package per contract, the same as the typed clients' (`bg.taxfiller.contracts.<contract>`: `taxengine`, `work`, ...):

| File                  | What                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<Contract>Server.kt` | One interface per operation, `<OperationId>Endpoint` (for example `GetPackHeaderEndpoint`), with the Spring Web mapping (path without `/v1`), the parameter bindings under the contract's names, `@ResponseStatus` for a single non-200 success and `ResponseEntity<T>` when the contract declares response headers or several success codes. At the top: the operations not generated, with the reason |
| `<Schema>.kt`         | A data class per schema the operations reach **that [libs/contract-clients](../contract-clients/README.md) does not already hold**. The clients' classes are reused (same package), so a server and its callers share one type                                                                                                                                                                          |

Types follow the clients' rules (decimal numbers `BigDecimal`, `date` `LocalDate`, enums `String`, nullability from
the contract). Not generated: paths outside `/v1`, bodies that are not JSON, cookie parameters.

The generator is `scripts/contract-servers.mjs` (with `scripts/lib/kotlin-server.mjs` and the clients'
`scripts/lib/kotlin-model.mjs`; tests in `scripts/contract-servers.test.mjs`). This module's own test
(`GeneratedServersTest`) serves a controller that declares no mapping and no parameter annotation through MockMvc.

## Implementing an endpoint

```kotlin
@RestController
class PackController(...) : GetPackHeaderEndpoint {
    @GetMapping("/{country}/{year}/pack") // repeated for the source scanners; contracts:check compares it
    @NoPermission(EngineAccess.RULE_PACK)
    override fun getPackHeader(
        country: String, // bound by the interface's @PathVariable("country")
        year: Int,
    ): PackHeader = PackContractMapper.header(service.header(packs.key(country, year)))
}
```

Add `implementation(project(":libs:contract-servers"))` to the service. Keep the access annotation (`@Requires`,
`@NoPermission`, `@DecidedInService`, `@ServiceCall`) and the mapping annotation on the controller method: the
permission matrix, the call map and the audit coverage read them from the controller's source. A method that needs
the `Principal`, an `@AuthorizedRecord` or another resolved argument cannot implement the interface yet (ADR 0004).

## Adopted so far

| Service    | Controller                           | Endpoints                                    |
| ---------- | ------------------------------------ | -------------------------------------------- |
| tax-engine | `PackController`, `PackUiController` | `GetPackHeaderEndpoint`, `GetPackUiEndpoint` |
