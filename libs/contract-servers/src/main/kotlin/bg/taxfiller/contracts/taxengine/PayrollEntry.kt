// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PayrollEntry` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollEntry(
    val ref: String,
    val person: PayrollPerson,
    val payroll: PayrollInput? = null,
    val civil: CivilContractInput? = null,
    val correction: String? = null,
    val accepted: Map<String, String>? = null,
    val row: Map<String, String>? = null,
    val personActivity: String? = null,
    val averaging: PayrollAveraging? = null,
    val hoursWorked: Int? = null,
    val overtimeHours: Int? = null,
    val civilDays: Int? = null,
    val latePaidOn: LocalDate? = null,
    val register: PayrollRegister? = null,
)
