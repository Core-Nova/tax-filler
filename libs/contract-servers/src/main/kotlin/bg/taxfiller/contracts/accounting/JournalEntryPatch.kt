// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `JournalEntryPatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class JournalEntryPatch(
    val entryDate: LocalDate? = null,
    val description: String? = null,
    val document: BookDocument? = null,
    val lines: List<JournalLineInput>? = null,
)
