// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `DetailsResponseStored` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class DetailsResponseStored(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val details: Map<String, String>,
    val taxResidence: String? = null,
    val children: List<Child>? = null,
    val spouse: Spouse? = null,
    val repairedHome: HomeAddress? = null,
)
