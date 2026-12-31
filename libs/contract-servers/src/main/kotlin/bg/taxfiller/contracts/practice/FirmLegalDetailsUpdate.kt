// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `FirmLegalDetailsUpdate` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmLegalDetailsUpdate(
    val name: String? = null,
    val seat: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val registerEntry: String? = null,
    val vatRegistered: Boolean? = null,
    val vatNumber: String? = null,
)
