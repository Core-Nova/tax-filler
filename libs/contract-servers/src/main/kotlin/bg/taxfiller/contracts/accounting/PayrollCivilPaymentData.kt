// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollCivilPaymentData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollCivilPaymentData(
    val entityId: UUID,
    val clientId: UUID,
    val personId: UUID,
    val kind: String,
    val contractNumber: String?,
    val contractDate: LocalDate?,
    val amount: String,
    val paidOn: LocalDate,
    val days: Int?,
    val insuredElsewhere: Boolean,
    val selfInsured: Boolean,
    val withholdInFourthQuarter: Boolean,
)
