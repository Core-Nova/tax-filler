// GENERATED from contracts/openapi/insights.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.insights

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate

/** `Report` of contracts/openapi/insights.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Report(
    val name: String,
    val asOf: Instant,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val rows: List<Any>,
    val partial: List<String>? = null,
    val totals: Map<String, String>? = null,
)
