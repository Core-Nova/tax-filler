// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PayrollContract` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContract(
    val insuredKind: String,
    val birthGroup: String,
    val category: Int? = null,
    val floorRow: Int? = null,
    val professionGroup: Int? = null,
    val accidentActivity: String? = null,
    val statutoryDailyHours: String? = null,
    val agreedDailyHours: String? = null,
    val startedOn: LocalDate? = null,
    val endedOn: LocalDate? = null,
    val main: Boolean? = null,
    val disabilityEnterprise: Boolean? = null,
)
