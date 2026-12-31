// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `InvoiceCreate` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InvoiceCreate(
    val clientId: UUID,
    val entityId: UUID? = null,
    val period: String,
    val lines: List<InvoiceLine>,
    val dueDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val recipient: InvoiceParty? = null,
    val note: String? = null,
)
