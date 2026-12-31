// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PlanOffer` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanOffer(
    val key: String,
    val price: Money,
    val termDays: Long,
    val termsVersion: String,
    val type: String? = null,
    val renews: Boolean? = null,
    val priceIncludesVat: Boolean? = null,
    val texts: Map<String, PlanOfferTexts>? = null,
)
