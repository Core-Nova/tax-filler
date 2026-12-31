// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PlanClosingItem` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanClosingItem(
    val id: UUID,
    val planKey: String,
    val status: String,
    val canWithdraw: Boolean,
    val canEnd: Boolean,
    val withdrawalEndsAt: Instant,
    val refundIfWithdrawn: Money? = null,
    val refundIfEnded: Money? = null,
    val refundWaiting: Boolean,
)
