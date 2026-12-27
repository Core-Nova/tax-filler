// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateLayout` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateLayout(
    val basis: CorporateBasis,
    val fileAvailable: Boolean,
    val fileNote: Map<String, String>,
    val entityKinds: List<CorporateOption>,
    val adjustments: List<CorporateAdjustmentOption>,
    val assetCategories: List<CorporateAssetCategoryView>,
    val donationKinds: List<CorporateOption>,
    val socialKinds: List<CorporateOption>,
    val useKinds: List<CorporateOption>,
    val paymentKinds: List<CorporateOption>,
    val sizes: List<CorporateOption>,
    val instalments: List<CorporateInstalmentView>,
)
