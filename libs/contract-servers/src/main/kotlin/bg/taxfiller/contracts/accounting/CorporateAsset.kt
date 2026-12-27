// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CorporateAsset` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateAsset(
    val ref: String,
    val category: String,
    val taxValue: String,
    val accumulated: String? = null,
    val accounting: String? = null,
    val months: Int? = null,
    val percent: String? = null,
    val option: String? = null,
    val acquiredOn: LocalDate? = null,
    val limitedYears: Int? = null,
)
