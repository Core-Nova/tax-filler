// GENERATED from contracts/openapi/audit.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.audit

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `ChainReport` of contracts/openapi/audit.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ChainReport(
    val day: LocalDate,
    val records: Int,
    val ok: Boolean,
    val lastHash: String?,
    val brokenAtSeq: Int?,
    val problem: String?,
)
