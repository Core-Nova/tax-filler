// GENERATED from contracts/openapi/document.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.document

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `BankTransaction` of contracts/openapi/document.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BankTransaction(
    val bookingDate: LocalDate,
    val valueDate: LocalDate? = null,
    val amount: String,
    val currency: String,
    val counterpartyName: String? = null,
    val counterpartyIban: String? = null,
    val reference: String? = null,
    val entryKey: String? = null,
)
