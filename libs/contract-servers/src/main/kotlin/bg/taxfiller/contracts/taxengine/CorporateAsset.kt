// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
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
