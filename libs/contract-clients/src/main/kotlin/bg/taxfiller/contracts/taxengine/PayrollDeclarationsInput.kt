// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `PayrollDeclarationsInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollDeclarationsInput(
    val period: String,
    val employer: PayrollEmployer,
    val entries: List<PayrollEntry>,
    val activeContracts: List<String>? = null,
    val paidIn: String? = null,
    val notAccrued: Boolean? = null,
    val taxPaid: List<PayrollTaxPaid>? = null,
    val sheet: PayrollSheetTotals? = null,
    val declaration6: List<Declaration6Column>? = null,
    val filedOn: LocalDate? = null,
    val paymentOrders: List<PayrollPaymentOrder>? = null,
)
