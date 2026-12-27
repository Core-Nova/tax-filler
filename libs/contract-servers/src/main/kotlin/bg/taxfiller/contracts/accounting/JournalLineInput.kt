// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `JournalLineInput` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JournalLineInput(
    val accountId: UUID,
    val debit: String? = null,
    val credit: String? = null,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val dueOn: LocalDate? = null,
    val note: String? = null,
    val currency: String? = null,
    val currencyAmount: String? = null,
)
