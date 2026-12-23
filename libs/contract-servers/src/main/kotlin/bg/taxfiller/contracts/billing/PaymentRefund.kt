// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PaymentRefund` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PaymentRefund(
    val id: UUID,
    val invoiceId: UUID,
    val paymentId: UUID,
    val amount: Money,
    val status: String,
    val failureCode: String? = null,
    val providerRef: String? = null,
    val requestedBy: String,
    val createdAt: Instant,
    val settledAt: Instant? = null,
)
