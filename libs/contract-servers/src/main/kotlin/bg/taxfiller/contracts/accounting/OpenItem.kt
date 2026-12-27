// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `OpenItem` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class OpenItem(
    val entryId: UUID,
    val lineNo: Int,
    val accountId: UUID,
    val accountCode: String,
    val partnerId: String?,
    val partnerName: String?,
    val documentNumber: String?,
    val date: LocalDate,
    val dueOn: LocalDate?,
    val amount: String,
    val remaining: String,
    val days: Int?,
    val band: String?,
)
