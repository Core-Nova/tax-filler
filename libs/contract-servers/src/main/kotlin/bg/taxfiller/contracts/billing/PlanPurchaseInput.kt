// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PlanPurchaseInput` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlanPurchaseInput(
    val planKey: String,
    val expressRequest: TextConsent? = null,
    val withdrawalAcknowledgement: TextConsent? = null,
    val termsVersion: String? = null,
    val taxYear: Int? = null,
    val country: String? = null,
)
