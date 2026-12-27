// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `ConditionalDeadline` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConditionalDeadline(
    val entityId: UUID,
    val clientId: UUID,
    val ruleKey: String,
    val conditions: List<ConditionalDeadlineCondition>,
    val optional: Boolean,
    val once: Boolean,
    val periods: List<ConditionalDeadlinePeriod>,
    val notApplicable: Boolean,
)
