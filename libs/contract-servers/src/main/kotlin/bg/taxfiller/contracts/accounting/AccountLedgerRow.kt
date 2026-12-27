// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `AccountLedgerRow` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountLedgerRow(
    val entryId: UUID,
    val lineNo: Int,
    val number: Int,
    val date: LocalDate,
    val description: String,
    val documentNumber: String?,
    val source: String,
    val partnerId: String?,
    val partnerName: String?,
    val against: List<String>,
    val debit: String,
    val credit: String,
    val balance: String,
)
