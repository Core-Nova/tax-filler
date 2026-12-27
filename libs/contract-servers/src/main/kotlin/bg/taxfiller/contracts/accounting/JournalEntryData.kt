// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `JournalEntryData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JournalEntryData(
    val entityId: UUID,
    val clientId: UUID,
    val entryDate: LocalDate,
    val description: String,
    val document: BookDocument?,
    val source: String,
    val origin: JournalOrigin?,
    val currency: String,
    val number: Int?,
    val total: String,
    val lines: List<JournalLine>,
    val reversalOf: UUID?,
    val reversedBy: UUID?,
    val createdBy: String,
    val postedBy: String?,
    val postedAt: Instant?,
)
