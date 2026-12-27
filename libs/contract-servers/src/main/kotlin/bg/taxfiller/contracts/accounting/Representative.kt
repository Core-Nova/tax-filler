// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `Representative` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Representative(
    val name: String,
    val capacity: String,
    val from: LocalDate,
    val to: LocalDate? = null,
    val town: String? = null,
    val postCode: String? = null,
    val address: String? = null,
)
