// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ServiceCatalogue` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ServiceCatalogue(
    val country: String,
    val version: Int,
    val verify: Boolean,
    val groups: List<CatalogueGroup>,
    val items: List<CatalogueService>,
)
