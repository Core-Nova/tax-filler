package bg.taxfiller.work.dto

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** One document of filing's `GET /v1/cases/{id}/documents/required` (tax-engine's `RequiredDocument`); other fields ignored. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingRequiredDocument(
    val docType: String? = null,
    val required: Boolean? = null,
    val count: Int? = null,
    val title: Map<String, String>? = null,
    val why: Map<String, String>? = null,
    val where: Map<String, String>? = null,
    val availableFrom: LocalDate? = null,
    val portalKind: String? = null,
)

/** The answer of filing's `GET /v1/cases/{id}/documents/required`. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FilingRequiredDocuments(
    val documents: List<FilingRequiredDocument>? = null,
)
