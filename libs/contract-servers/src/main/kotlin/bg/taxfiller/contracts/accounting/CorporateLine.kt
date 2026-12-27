// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateLine` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateLine(
    val section: String,
    val key: String,
    val ref: String?,
    val formCode: String?,
    val formRow: String?,
    val name: BgEn,
    val source: String?,
    val percent: String?,
    val amount: String,
    val entered: Boolean,
    val difference: String?,
    val explanation: BgEn,
    val legalRef: String?,
    val verify: Boolean,
)
