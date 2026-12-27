// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatViesRow` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatViesRow(
    val number: Int,
    val partnerVatNumber: String,
    val goods: String,
    val triangular: String,
    val services: String,
    val period: String? = null,
)
