// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateSizeInput` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateSizeInput(
    val entityKind: String,
    val years: List<CorporateYearEnd>,
    val category: String? = null,
    val publicInterest: Boolean? = null,
    val publicBenefit: Boolean? = null,
    val adoptionMediation: Boolean? = null,
    val financingReceived: String? = null,
)
