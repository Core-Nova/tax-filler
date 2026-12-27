// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatVies` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatVies(
    val required: Boolean,
    val derived: Boolean,
    val rows: List<VatViesRow>,
    val callOff: List<VatCallOffRow>,
    val goods: String,
    val triangular: String,
    val services: String,
    val total: String,
)
