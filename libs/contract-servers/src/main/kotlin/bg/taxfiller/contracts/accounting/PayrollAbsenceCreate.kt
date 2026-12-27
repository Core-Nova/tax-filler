// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollAbsenceCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollAbsenceCreate(
    val contractId: UUID,
    val kind: String,
    val from: LocalDate,
    val to: LocalDate,
    val continuation: Boolean? = null,
    val insuredElsewhere: Boolean? = null,
    val dailyPay: String? = null,
)
