// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PayrollInputValues` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollInputValues(
    val items: List<PayrollKindAmount>? = null,
    val deductions: List<PayrollKindAmount>? = null,
    val daysWorked: Int? = null,
    val hoursWorked: Int? = null,
    val overtimeHours: Int? = null,
    val averagingMonths: Int? = null,
    val averagingOrder: Int? = null,
    val insurableElsewhere: String? = null,
    val garnishmentLimit: String? = null,
    val leaveBalance: Int? = null,
    val unpaidDaysBefore: Int? = null,
    val changeExplained: Boolean? = null,
)
