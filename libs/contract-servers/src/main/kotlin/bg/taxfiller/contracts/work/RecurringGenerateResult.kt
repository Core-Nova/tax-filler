// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `RecurringGenerateResult` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class RecurringGenerateResult(
    val asOf: LocalDate,
    val created: Int,
    val existing: Int,
    val templates: Int,
    val missingRules: List<String>,
)
