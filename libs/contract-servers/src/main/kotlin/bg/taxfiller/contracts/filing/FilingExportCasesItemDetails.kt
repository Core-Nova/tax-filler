// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `FilingExportCasesItemDetails` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingExportCasesItemDetails(
    val firstName: String? = null,
    val middleName: String? = null,
    val lastName: String? = null,
    val egn: String? = null,
    val iban: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val values: Map<String, String>? = null,
    val taxResidence: String? = null,
    val children: List<Child>? = null,
    val spouse: Spouse? = null,
    val repairedHome: HomeAddress? = null,
)
