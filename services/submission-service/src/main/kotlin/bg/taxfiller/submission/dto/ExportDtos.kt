package bg.taxfiller.submission.dto

import java.time.Instant
import java.util.UUID

/** `GET /v1/users/me/export`: the caller's prepared returns, without the stored snapshot; the PDF holds the figures. */
data class SubmissionExportDto(
    val preparations: List<ExportPreparationDto>,
)

data class ExportPreparationDto(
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
    /** Path of the PDF in this service (`/preparations/{id}/form.pdf`); the BFF turns it into its own link. */
    val pdfPath: String,
)
