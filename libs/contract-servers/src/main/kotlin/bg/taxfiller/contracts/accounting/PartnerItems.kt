// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PartnerItems` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PartnerItems(
    val partnerId: String?,
    val partnerName: String?,
    val total: String,
    val bands: Map<String, String>,
    val items: List<OpenItem>,
)
