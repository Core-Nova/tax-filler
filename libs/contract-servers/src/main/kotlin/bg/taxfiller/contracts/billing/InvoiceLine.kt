// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `InvoiceLine` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InvoiceLine(
    val id: UUID? = null,
    val description: String? = null,
    val quantity: String? = null,
    val unitPrice: String? = null,
    val vatRate: String? = null,
    val noVatReason: String? = null,
    val engagementId: UUID? = null,
    val extraWorkId: UUID? = null,
    val jobId: UUID? = null,
    val serviceKey: String? = null,
    val net: String? = null,
    val vat: String? = null,
    val total: String? = null,
    val original: LineOriginal? = null,
    val creditedLineId: UUID? = null,
)
