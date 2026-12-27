// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CatalogueServiceDetail` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CatalogueServiceDetail(
    val service: CatalogueService,
    val steps: List<LocalisedText>,
    val documents: List<CatalogueDocument>,
    val deadlines: List<String>,
    val dueRule: String? = null,
    val dueDays: Int,
    val leadDays: Int? = null,
    val preparedBy: String,
    val review: String,
    val clientApproves: Boolean,
    val records: List<String>,
    val verifyNote: LocalisedText? = null,
)
