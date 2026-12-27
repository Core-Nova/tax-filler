// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `BankMovementData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BankMovementData(
    val entityId: UUID,
    val clientId: UUID,
    val accountId: UUID,
    val statementId: UUID,
    val position: Int,
    val bookingDate: LocalDate,
    val valueDate: LocalDate?,
    val amount: String,
    val currency: String,
    val bookAmount: String?,
    val counterpartyName: String?,
    val counterpartyIban: String?,
    val reference: String?,
    val entryKey: String?,
)
