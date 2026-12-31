package bg.taxfiller.filing.dto

import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `GET /v1/users/me/export`: every case of the caller with what is stored for it. Personal values are in clear: it is the owner's own copy. */
data class FilingExportDto(
    val cases: List<CaseExportDto>,
)

data class CaseExportDto(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    val rulePackVersion: String?,
    /** The return's country and its pinned pack version (CY09). */
    val country: String,
    val packVersion: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Where the interview ended in a stop screen, if it did. */
    val outcome: ExportOutcomeDto?,
    val answers: Map<String, Any?>,
    val details: ExportDetailsDto?,
    val documents: List<ExportDocumentDto>,
    val computation: ExportComputationDto?,
    /** `original`, or `corrective` with the filed case and version it corrects (V49). */
    val kind: String,
    val originalCaseId: UUID?,
    val originalVersion: Int?,
    /** The person's own note when they sent the return back. */
    val statusNote: String?,
    /** When the person sent the questionnaire to their firm. */
    val submittedAt: Instant?,
    val filedAt: Instant?,
    /** The person's own note of the day they paid. */
    val paidOn: LocalDate?,
    val history: List<ExportHistoryDto>,
    /** As the person sees them in the app. */
    val documentRequests: List<DocumentRequestDto>,
)

/** One change of the case with the values before and after. Who made it is a role, never an id or a name. */
data class ExportHistoryDto(
    val seq: Int,
    val kind: String,
    val at: Instant,
    val caseVersion: Int?,
    val subject: String?,
    val actorRole: String,
    val before: JsonNode?,
    val after: JsonNode?,
)

data class ExportOutcomeDto(
    val key: String,
    val reason: String,
    val questionKey: String?,
)

data class ExportDetailsDto(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val egn: String?,
    val iban: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    /** The computation inputs (children, reliefs, advance payments) as saved. */
    val values: Map<String, String>,
    val taxResidence: String? = null,
    /** The children of forms 2005 and 2006, numbers in clear (the owner's own copy). */
    val children: List<ChildDto> = emptyList(),
    /** The spouse of Appendix 10 Part V, number in clear (the owner's own copy). */
    val spouse: SpouseDto? = null,
    /** The address of the repaired home of Appendix 10 Part VIII. */
    val repairedHome: HomeAddressDto? = null,
)

data class ExportDocumentDto(
    val documentId: UUID,
    val docType: String,
    /** `SCANNED` or `TYPED`. */
    val source: String,
    val confirmedAt: Instant,
    val fields: Map<String, Any?>,
)

data class ExportComputationDto(
    val caseVersion: Int,
    val rulePackVersion: String,
    val computedAt: Instant,
    val result: JsonNode,
)
