// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatReadResult` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatReadResult(
    val period: String?,
    val currency: String,
    val vatNumber: String?,
    val registrantName: String?,
    val declarantName: String?,
    val sales: List<VatLedgerRow>,
    val purchases: List<VatLedgerRow>,
    val vies: List<VatViesRow>,
    val callOff: List<VatCallOffRow>,
    val declaredCells: Map<String, String>,
    val findings: List<VatFinding>,
)
