// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateAdvancesInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAdvancesInput(
    val entityKind: String,
    val forecastProfit: String,
    val netSalesTwoYearsBefore: String? = null,
    val foundedYear: Int? = null,
    val reorganised: Boolean? = null,
    val voluntary: Boolean? = null,
    val expectedProfit: String? = null,
)
