// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `JournalLine` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JournalLine(
    val accountId: UUID,
    val accountCode: String,
    val debit: String,
    val credit: String,
    val partnerId: String?,
    val partnerName: String?,
    val dueOn: LocalDate?,
    val note: String?,
    val currency: String?,
    val currencyAmount: String?,
)
