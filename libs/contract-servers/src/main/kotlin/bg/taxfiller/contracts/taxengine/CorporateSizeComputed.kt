// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `CorporateSizeComputed` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateSizeComputed(
    val category: String,
    val name: Map<String, String>,
    val nextYearCategory: String,
    val prepares: Map<String, String>,
    val publishes: Map<String, String>,
    val years: List<CorporateSizeYear>,
    val audit: CorporateAudit,
    val legalRef: String,
    val findings: List<RuleFinding>,
)
