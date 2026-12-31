// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `FilingExportCasesItem` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingExportCasesItem(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    val rulePackVersion: String? = null,
    val country: String? = null,
    val packVersion: String? = null,
    val createdAt: Instant,
    val updatedAt: Instant,
    val outcome: FilingExportCasesItemOutcome? = null,
    val answers: Map<String, Any?>,
    val details: FilingExportCasesItemDetails? = null,
    val documents: List<FilingExportCasesItemDocumentsItem>,
    val computation: FilingExportCasesItemComputation? = null,
    val kind: String,
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    val statusNote: String? = null,
    val submittedAt: Instant? = null,
    val filedAt: Instant? = null,
    val paidOn: LocalDate? = null,
    val history: List<ExportHistoryEntry>,
    val documentRequests: List<DocumentRequest>,
)
