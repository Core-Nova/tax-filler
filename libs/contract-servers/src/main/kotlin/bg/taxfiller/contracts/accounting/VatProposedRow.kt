// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `VatProposedRow` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatProposedRow(
    val fields: VatRowFields,
    val month: String? = null,
    val reasons: List<BgEn>,
    val legalRefs: List<String>,
    val verify: Boolean,
)
