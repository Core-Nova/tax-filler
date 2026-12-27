// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PostingRule` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PostingRule(
    val key: String,
    val source: String,
    val selector: String?,
    val optional: Boolean,
    val verify: Boolean,
    val name: BgEn,
    val description: BgEn,
    val lines: List<PostingRuleLine>,
    val enabled: Boolean,
    val version: Int,
    val accounts: Map<String, String>,
)
