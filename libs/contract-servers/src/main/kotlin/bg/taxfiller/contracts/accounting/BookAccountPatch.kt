// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `BookAccountPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BookAccountPatch(
    val code: String? = null,
    val name: String? = null,
    val nameEn: String? = null,
    val type: String? = null,
    val role: String? = null,
    val taxTag: String? = null,
    val currency: String? = null,
    val parentCode: String? = null,
    val verify: Boolean? = null,
)
