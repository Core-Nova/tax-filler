// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `EstimateInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class EstimateInput(
    val taxYear: Int,
    val country: String? = null,
    val employmentTaxable: String? = null,
    val employmentTaxWithheld: String? = null,
    val freelanceGross: String? = null,
    val rentGross: String? = null,
    val rentTaxPaid: String? = null,
    val children: Int? = null,
    val otherReliefs: String? = null,
)
