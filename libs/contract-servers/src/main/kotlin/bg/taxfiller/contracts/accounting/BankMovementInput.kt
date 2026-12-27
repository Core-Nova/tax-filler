// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `BankMovementInput` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BankMovementInput(
    val position: Int,
    val bookingDate: LocalDate,
    val valueDate: LocalDate? = null,
    val amount: String,
    val currency: String,
    val bookAmount: String? = null,
    val counterpartyName: String? = null,
    val counterpartyIban: String? = null,
    val reference: String? = null,
    val entryKey: String? = null,
)
