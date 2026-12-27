// GENERATED from contracts/openapi/work.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `JobData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JobData(
    val title: String,
    val entityId: UUID,
    val clientId: UUID,
    val serviceKey: String,
    val period: String? = null,
    val engagementId: UUID? = null,
    val preparerId: UUID? = null,
    val reviewerId: UUID? = null,
    val due: LocalDate? = null,
    val budgetHours: BigDecimal? = null,
    val spentHours: BigDecimal? = null,
    val documents: JobDataDocuments? = null,
    val nraNumber: String? = null,
    val filedAt: Instant? = null,
    val fee: Money? = null,
    val budgetAmount: Money? = null,
    val billingHold: Boolean? = null,
    val coveredFor: UUID? = null,
    val caseId: UUID? = null,
    val templateId: UUID? = null,
    val holds: List<String>? = null,
)
