// GENERATED from contracts/openapi/billing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.billing

import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.Optional
import java.util.UUID

/**
 * `GET /v1/workspaces/{id}/slots/{season}/facts` of billing-service (`getWorkspaceSlotFacts`).
 * Call map: filing-slot-facts.
 */
interface GetWorkspaceSlotFactsApi {
    fun getWorkspaceSlotFacts(
        id: UUID,
        season: Int,
        query: GetWorkspaceSlotFactsQuery,
        bearer: String,
    ): WorkspaceSlots
}

/** The query parameters of `getWorkspaceSlotFacts`. */
data class GetWorkspaceSlotFactsQuery(
    val taxpayerId: UUID? = null,
)

/**
 * `GET /v1/invoice-totals` of billing-service (`listInvoiceTotals`).
 * Call map: insights-invoice-totals.
 */
interface ListInvoiceTotalsApi {
    fun listInvoiceTotals(
        query: ListInvoiceTotalsQuery,
        bearer: String,
    ): InvoiceTotalList
}

/** The query parameters of `listInvoiceTotals`. */
data class ListInvoiceTotalsQuery(
    val ids: List<UUID>? = null,
)

/**
 * billing-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with billing-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class BillingRestClient(
    private val http: RestClient,
) : GetWorkspaceSlotFactsApi,
    ListInvoiceTotalsApi {
    override fun getWorkspaceSlotFacts(
        id: UUID,
        season: Int,
        query: GetWorkspaceSlotFactsQuery,
        bearer: String,
    ): WorkspaceSlots =
        http
            .get()
            .uri { builder ->
                builder
                    .path("/v1/workspaces/{id}/slots/{season}/facts")
                    .queryParamIfPresent("taxpayerId", Optional.ofNullable(query.taxpayerId))
                    .build(id, season)
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(WorkspaceSlots::class.java)
            ?: throw RestClientException("billing-service getWorkspaceSlotFacts: empty answer")

    override fun listInvoiceTotals(
        query: ListInvoiceTotalsQuery,
        bearer: String,
    ): InvoiceTotalList =
        http
            .get()
            .uri { builder ->
                builder
                    .path("/v1/invoice-totals")
                    .queryParamIfPresent("ids", Optional.ofNullable(query.ids?.joinToString(",")))
                    .build()
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(InvoiceTotalList::class.java)
            ?: throw RestClientException("billing-service listInvoiceTotals: empty answer")
}
