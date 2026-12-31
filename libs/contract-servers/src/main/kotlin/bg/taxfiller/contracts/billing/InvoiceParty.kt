// GENERATED from contracts/openapi/billing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.billing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `InvoiceParty` of contracts/openapi/billing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InvoiceParty(
    val name: String? = null,
    val address: String? = null,
    val identificationNumber: String? = null,
    val vatNumber: String? = null,
    val individual: Boolean? = null,
)
