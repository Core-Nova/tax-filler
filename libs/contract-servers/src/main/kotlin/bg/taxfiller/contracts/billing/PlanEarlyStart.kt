// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `PlanEarlyStart` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanEarlyStart(
    val requestVersion: String,
    val requestedAt: Instant,
    val acknowledgementVersion: String,
    val acknowledgedAt: Instant,
)
