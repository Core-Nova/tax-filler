// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PayrollContractTerms` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollContractTerms(
    val from: LocalDate,
    val agreementNumber: String? = null,
    val basicPay: String,
    val statutoryDailyHours: String? = null,
    val agreedDailyHours: String? = null,
    val insuredKind: String,
    val category: Int? = null,
    val floorRow: Int? = null,
    val professionGroup: Int? = null,
    val accidentActivity: String? = null,
    val positionCode: String? = null,
    val positionName: String? = null,
    val personActivity: String? = null,
    val disabilityEnterprise: Boolean? = null,
    val seniorityFrom: LocalDate? = null,
    val seniorityPercent: String? = null,
)
