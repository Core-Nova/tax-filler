// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `DeadlineData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DeadlineData(
    val entityId: UUID,
    val clientId: UUID? = null,
    val ruleKey: String,
    val year: Int? = null,
    val period: String? = null,
    val title: String? = null,
    val due: LocalDate,
    val jobId: UUID? = null,
    val generated: Boolean? = null,
    val statutoryDue: LocalDate? = null,
    val registrationId: UUID? = null,
    val penaltyMax: String? = null,
    val penaltyCurrency: String? = null,
    val penaltyRef: String? = null,
    val penaltyVerify: Boolean? = null,
    val riskScore: String? = null,
)
