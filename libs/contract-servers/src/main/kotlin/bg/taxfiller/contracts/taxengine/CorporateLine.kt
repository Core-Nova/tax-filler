// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateLine` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateLine(
    val section: String,
    val key: String,
    val ref: String?,
    val formCode: String?,
    val formRow: String?,
    val name: Map<String, String>,
    val source: String?,
    val percent: String?,
    val amount: String,
    val entered: Boolean,
    val difference: String?,
    val explanation: Map<String, String>,
    val legalRef: String?,
    val verify: Boolean,
)
