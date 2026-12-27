// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollCivilPaymentCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollCivilPaymentCreate(
    val personId: UUID,
    val kind: String,
    val contractNumber: String? = null,
    val contractDate: LocalDate? = null,
    val amount: String,
    val paidOn: LocalDate,
    val days: Int? = null,
    val insuredElsewhere: Boolean? = null,
    val selfInsured: Boolean? = null,
    val withholdInFourthQuarter: Boolean? = null,
)
