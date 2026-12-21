// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `ReturnSummary` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ReturnSummary(
    val caseId: UUID,
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val computedAt: Instant,
    val caseVersion: Int,
    val current: Boolean,
    val incomes: List<SummaryLine>,
    val withheld: String,
    val reliefs: List<SummaryLine>,
    val result: ReturnSummaryResult,
    val verify: List<String>,
    val paidOn: LocalDate? = null,
)
