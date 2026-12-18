package bg.taxfiller.identity.dto

/** One document of `GET /v1/legal` (V05): its key, the version in force, when it is in force from, its languages. */
data class LegalDocumentDto(
    val document: String,
    val version: String,
    /** ISO date (`2027-02-01`) the version is in force from; null while the text is a draft. */
    val effective: String?,
    val languages: List<String>,
)

/** `GET /v1/legal` (V05): the legal documents identity serves, in a stable order. */
data class LegalIndexDto(
    val defaultLanguage: String,
    val documents: List<LegalDocumentDto>,
)
