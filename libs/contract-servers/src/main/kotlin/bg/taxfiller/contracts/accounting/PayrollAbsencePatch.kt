// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PayrollAbsencePatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollAbsencePatch(
    val contractId: UUID? = null,
    val kind: String? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val continuation: Boolean? = null,
    val insuredElsewhere: Boolean? = null,
    val dailyPay: String? = null,
)
