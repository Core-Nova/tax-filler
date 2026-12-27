// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `JournalEntryCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JournalEntryCreate(
    val entityId: UUID,
    val entryDate: LocalDate,
    val description: String,
    val document: BookDocument? = null,
    val source: String? = null,
    val lines: List<JournalLineInput>,
)
