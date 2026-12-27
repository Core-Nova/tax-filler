// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateAdvancesComputed` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAdvancesComputed(
    val kind: String?,
    val reason: Map<String, String>?,
    val legalRef: String?,
    val taxPercent: String,
    val forecastTax: String,
    val total: String,
    val declaration: RuleDueDate?,
    val instalments: List<CorporateInstalment>,
    val review: CorporateForecastReview?,
    val findings: List<RuleFinding>,
)
