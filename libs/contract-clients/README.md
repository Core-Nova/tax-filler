# libs/contract-clients

Typed Kotlin clients of the service-to-service hops (F02), **generated** from
[contracts/openapi](../../contracts/README.md) for exactly the hops of
[contracts/service-calls.yaml](../../contracts/service-calls.yaml) that a Kotlin service makes with a token
(`auth: service` or `user`). Do not edit `src/main`: change the contract or the call map and run
`pnpm contracts:clients`. `pnpm contracts:check` (part of `pnpm lint`) regenerates in memory and fails when a
committed file is missing, out of date or stale, and when a hop's route is not an operation of its target's
contract.

## What is generated

One package per target service, `bg.taxfiller.contracts.<target>` (`taxengine`, `identity`, `filing`, ...):

| File                | What                                                                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<Schema>.kt`       | A data class per object schema the called operations reach (inline objects get `<Parent><Property>`). Unknown fields are ignored; a property is non-null only when it is required and not nullable in the contract                                             |
| `<Target>Client.kt` | One interface per called operation, `<OperationId>Api` (for example `GetDeadlinesApi`), with the call-map ids that use it; a `<Operation>Query` class when it takes query parameters; and `<Target>RestClient(http: RestClient)`, which implements all of them |

Types: decimal numbers are `BigDecimal` and money stays the contract's string (never `Double`), `date` is
`LocalDate`, `date-time` `Instant`, `uuid` `UUID`; enums are `String`, because most lists in the contracts are open
(a value added on the server must not break a reader). Every method takes the bearer token last: the service's own
token for an `auth: service` hop (libs/security `ClientCredentialsTokens`), the person's for an `auth: user` hop.
Errors are Spring's: an error status is `HttpClientErrorException`/`HttpServerErrorException`, an answer that is not
of the contract's shape is a `RestClientException` caused by `HttpMessageNotReadableException`.

The generator is `scripts/contract-clients.mjs` (with `scripts/lib/kotlin-model.mjs` and `scripts/lib/kotlin-api.mjs`;
tests in `scripts/contract-clients.test.mjs`); this module's own test (`GeneratedClientsTest`) runs the generated code
against a local HTTP server.

## Using a generated client

A service's `client/` class depends on the interface, its `config/` wires the implementation:

```kotlin
// client/: the adapter from the contract's shape to the service's own model
class TaxEngineDeadlineSource(private val engine: GetDeadlinesApi, private val tokens: ServiceTokenSource, ...)

// config/
TaxEngineDeadlineSource(TaxEngineRestClient(RestClient.builder().baseUrl(filing.engineUrl).build()), tokens, ...)
```

Add `implementation(project(":libs:contract-clients"))` to the service. The call-map check
(`scripts/service-calls.test.mjs`) counts a `client/` file that imports `bg.taxfiller.contracts.` as an HTTP client
(it must be a `caller` in the call map) and as one that sends the bearer token.

## Migrated so far

| Hop (call map)                                           | Client                                                                                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `filing-reminder-deadlines`, `filing-correction-windows` | filing-service `TaxEngineDeadlineSource`, `TaxEngineCorrectionWindows` (`GetDeadlinesApi`)                                               |
| `filing-jurisdictions`                                   | filing-service `TaxEngineJurisdictions` (`ListJurisdictionsApi`)                                                                         |
| `filing-slot-facts`                                      | filing-service `BillingSlotFacts` (`GetWorkspaceSlotFactsApi`)                                                                           |
| `billing-engagement-fees`                                | billing-service `HttpEngagementFees` (`GetEngagementApi`)                                                                                |
| `billing-workspace-membership`                           | billing-service `IdentityWorkspaceMembership` (`GetMyWorkspaceApi`)                                                                      |
| `billing-bank-statement`, `billing-client-names`         | billing-service `HttpBankStatements` (`FileStatementApi`), `HttpClientNames` (`GetClientGroupApi`, `GetEntityApi`)                       |
| `insights-invoice-totals`, `insights-time-values`        | insights-service `HttpBillingTotals` (`ListInvoiceTotalsApi`), `HttpTimeValues` (`GetTimeValuesApi`)                                     |
| `submission-reads-case`                                  | submission-service `HttpFilingClient` (`GetCaseApi`, `GetMissingApi`, `GetComputationApi`, `GetDetailsApi`, `GetChildrenDeclarationApi`) |

## Migrating the rest

The other hops already have their generated interface; each hand-written client moves over on its own, with its tests:

1. Take the interface (`<Operation>Api`) in the client's constructor instead of the `RestClient`, and wire
   `<Target>RestClient` in `config/`.
2. Replace the `JsonNode` reading by the data class; keep the client's own rules (a 404 that means "none", the
   failure codes it logs). An answer that is not of the contract's shape now fails in the read: map
   `RestClientException` with an `HttpMessageNotReadableException` cause to the client's "unreadable" case.
3. Make the test stubs answer the contract's full shape (required fields included): a stub that the contract would
   not produce is a test of something that cannot happen.

Also migrated (F02a): practice-service `HttpPortalInvitations` (`CreateContactInviteApi`), conversation-service
`HttpClientNames` (`GetClientGroupApi`, `GetEntityApi`) and `HttpContactDirectory` (`MatchContactsByEmailApi`), work-service `TaxEngineDeadlineSource` (`GetDeadlinesApi`; no caller
token is now 503 `engine_unavailable` instead of an unauthenticated call the engine would refuse), notification-service
`HttpRecipientDirectory` (the generated identity `ContactPoints` class; transport kept, see below). submission-service
`HttpFilingClient` was already on the generated filing client.

Left, with the reason:

- conversation-service `HttpRecordReads` (`GetJobApi`, `GetTaskApi` exist): its owners come from
  `CONVERSATION_COMMENT_RECORDS`, one full record URL per kind (`work:job=http://.../v1/jobs`, also practice records), so
  moving it means changing that setting to service URLs and the deployment with it. Left as it is until that is decided.
- notification-service `HttpRecipientDirectory` runs on `java.net.http` with its own time limits, one retry on 401 and
  errors without causes, so it uses only the generated `ContactPoints` class (read with the service's `ObjectMapper`,
  which needs the Kotlin module) and keeps its transport. Its check that `email` is present (null allowed) stays a
  `has("email")` test on the tree, because the generator does not emit `@JsonProperty(required = true)` yet. No generated
  `<Target>RestClient` is used there: the token call (`notification-token`, `client-secret`) is not a bearer hop.
- notification-service `ExpoPushSender`, `TextProviders`: calls to providers outside the cluster, not in a contract.
- filing-service `TaxEngine` client (compute, missing, ...): the generated `taxengine` client has `ComputeApi`,
  `MissingApi` and the other operations; switching filing over is left to the agent that owns filing-service.
- api-gateway has no `config.schema.yaml`: it is Kong (declarative config in `deploy/`), with no `application.yml`
  and no Spring properties, so `pnpm config:check` has nothing to check there.
- conversation-service `HttpAttachmentFiler` (target document-service, Python: no generated client).

A client that needs its own timeouts builds the `RestClient` in `config/` (insights-service and practice-service
`timedRestClient`) and hands it to the generated `<Target>RestClient`. The BFF uses packages/api-types, not this library;
document-service (Python) makes no hop to another service.
