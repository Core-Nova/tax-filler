// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `ErasureResult` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ErasureResult(
    val dryRun: Boolean,
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
    val keepUntil: LocalDate?,
    val payroll: PayrollErasure? = null,
    val bookkeeping: BookkeepingErasure? = null,
    val corporateYears: Int? = null,
)
