// GENERATED from contracts/openapi/submission.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.submission

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `SubmissionExportPreparationsItem` of contracts/openapi/submission.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SubmissionExportPreparationsItem(
    val id: UUID,
    val caseId: UUID,
    val taxYear: Int,
    val currency: String,
    val caseVersion: Int,
    val rulePackVersion: String,
    val status: String,
    val createdAt: Instant,
    val channels: List<String>,
    val electronicOnly: Boolean,
    val pdfPath: String,
)
