// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `PlanWithdrawal` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanWithdrawal(
    val statementVersion: String,
    val receivedAt: Instant,
    val refund: Money,
    val refundStatus: String? = null,
    val refundPaidAt: Instant? = null,
)
