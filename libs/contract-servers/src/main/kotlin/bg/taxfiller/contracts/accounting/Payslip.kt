// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `Payslip` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Payslip(
    val ref: UUID,
    val kind: String,
    val personId: UUID,
    val personName: String,
    val contractNumber: String?,
    val positionName: String?,
    val parts: List<PayrollPayPart>,
    val absences: List<PayrollAbsenceDays>,
    val pay: PayrollComputedPay?,
    val civil: PayrollComputedCivil?,
)
