// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CatalogueService` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CatalogueService(
    val key: String,
    val name: LocalisedText,
    val group: String,
    val description: LocalisedText,
    val buyers: List<String>,
    val recurrence: String,
    val stepCount: Int,
    val documentCount: Int,
    val verify: Boolean,
    val firmService: FirmServiceRef? = null,
)
