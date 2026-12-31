// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `ConsumerTrader` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ConsumerTrader(
    val name: String,
    val seat: String,
    val address: String,
    val phone: String,
    val email: String,
    val registerEntry: String,
    val vatRegistered: Boolean,
    val vatNumber: String?,
)
