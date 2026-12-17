package bg.taxfiller.filing.dto

import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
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
