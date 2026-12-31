// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PublicFirmService` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PublicFirmService(
    val key: String,
    val name: String,
    val description: String? = null,
    val recurrence: String? = null,
    val vatRate: String?,
    val feeFrom: Money? = null,
)
