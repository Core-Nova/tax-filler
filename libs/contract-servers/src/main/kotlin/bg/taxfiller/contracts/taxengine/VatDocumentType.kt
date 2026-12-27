// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatDocumentType` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatDocumentType(
    val code: String,
    val name: Map<String, String>,
    val ledgers: List<String>,
    val returnLedgers: List<String>,
    val until: String?,
    val verify: Boolean,
)
