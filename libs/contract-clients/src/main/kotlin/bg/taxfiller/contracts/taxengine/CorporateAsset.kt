// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CorporateAsset` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAsset(
    val ref: String,
    val category: String,
    val taxValue: String,
    val accumulated: String? = null,
    val months: Int? = null,
    val percent: String? = null,
    val option: String? = null,
    val acquiredOn: LocalDate? = null,
    val limitedYears: Int? = null,
)
