// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollLayout` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollLayout(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val periods: List<PayrollPeriod>,
    val months: List<PayrollMonth>,
    val daysOff: List<PayrollDayOff>,
    val rates: List<PayrollRate>,
    val insuredKinds: List<PayrollInsuredKind>,
    val professionGroups: List<PayrollCode>,
    val floors: List<PayrollFloor>,
    val activities: List<PayrollActivity>,
    val payItems: List<PayrollCode>,
    val absences: List<PayrollCode>,
    val deductions: List<PayrollCode>,
    val civilKinds: List<PayrollCode>,
    val declaration1: List<PayrollField>,
    val declaration6: List<PayrollField>,
    val paymentKinds: List<PayrollCode>,
    val rules: List<PayrollRule>,
    val fileNote: Map<String, String>,
    val verify: List<PayrollNote>,
    val notChecked: List<PayrollNote>,
)
