// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatSettings` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatSettings(
    val from: LocalDate,
    val to: LocalDate? = null,
    val periodKind: String? = null,
    val cashAccounting: Boolean? = null,
    val intrastatArrivals: Boolean? = null,
    val intrastatDispatches: Boolean? = null,
    val oss: Boolean? = null,
)
