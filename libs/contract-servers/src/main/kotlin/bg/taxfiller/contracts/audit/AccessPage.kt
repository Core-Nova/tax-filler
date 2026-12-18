// GENERATED from contracts/openapi/audit.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.audit

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `AccessPage` of contracts/openapi/audit.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccessPage(
    val items: List<AccessEntry>,
    val nextCursor: String?,
)
