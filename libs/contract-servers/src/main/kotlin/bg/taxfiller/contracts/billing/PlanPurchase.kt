// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `PlanPurchase` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanPurchase(
    val id: UUID,
    val planKey: String,
    val price: Money,
    val status: String,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val serviceStartsAt: Instant,
    val canWithdraw: Boolean,
    val earlyStart: PlanEarlyStart? = null,
    val withdrawal: PlanWithdrawal? = null,
    val termsVersion: String? = null,
    val performedAt: Instant? = null,
    val payment: PlanPayment? = null,
    val type: String? = null,
    val taxYear: Int? = null,
    val country: String? = null,
    val canEnd: Boolean? = null,
    val ending: PlanEnding? = null,
)
