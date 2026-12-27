// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatPosting` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatPosting(
    val ledger: String,
    val row: VatLedgerRow,
    val period: String?,
    val rules: List<String>,
    val reasons: List<Map<String, String>>,
    val legalRefs: List<String>,
    val verify: Boolean,
)
