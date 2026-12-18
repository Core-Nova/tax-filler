// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `Payment` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Payment(
    val id: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val amount: Money,
    val paidOn: LocalDate,
    val method: String,
    val source: String,
    val reference: String? = null,
    val recordedBy: String? = null,
    val createdAt: Instant? = null,
)
