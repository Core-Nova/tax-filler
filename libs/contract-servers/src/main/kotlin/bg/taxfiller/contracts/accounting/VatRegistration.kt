// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `VatRegistration` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatRegistration(
    val vatNumber: String,
    val ground: String,
    val from: LocalDate,
    val to: LocalDate? = null,
    val address: String? = null,
)
