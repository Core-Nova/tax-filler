// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `StaffPlanPurchase` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class StaffPlanPurchase(
    val id: UUID,
    val accountId: UUID,
    val planKey: String,
    val price: Money,
    val status: String,
    val concludedAt: Instant,
    val withdrawnAt: Instant? = null,
    val endedAt: Instant? = null,
    val refund: Money? = null,
    val refundStatus: String? = null,
    val refundPaidAt: Instant? = null,
    val refundReference: String? = null,
)
