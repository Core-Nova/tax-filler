// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CalendarView` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CalendarView(
    val scope: String,
    val from: LocalDate,
    val to: LocalDate,
    val layers: List<String>,
    val items: List<CalendarItem>,
)
