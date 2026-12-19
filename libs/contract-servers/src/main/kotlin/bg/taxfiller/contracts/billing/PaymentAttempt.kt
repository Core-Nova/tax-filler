// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `PaymentAttempt` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PaymentAttempt(
    val id: UUID,
    val invoiceId: UUID,
    val paymentMethodId: UUID,
    val kind: String,
    val status: String,
    val amount: Money,
    val collectOn: LocalDate? = null,
    val failureReason: String? = null,
    val actionUrl: String? = null,
    val createdAt: Instant,
    val updatedAt: Instant,
)
