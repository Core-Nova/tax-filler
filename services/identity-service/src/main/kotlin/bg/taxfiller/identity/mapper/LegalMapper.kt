package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.LegalDocumentDto
import bg.taxfiller.identity.dto.LegalIndexDto
import bg.taxfiller.identity.model.LegalDocument

/** Legal documents to their wire shape (V05). */
object LegalMapper {
    fun index(
        languages: List<String>,
        documents: List<LegalDocument>,
    ): LegalIndexDto =
        LegalIndexDto(
            defaultLanguage = languages.first(),
            documents = documents.map { LegalDocumentDto(it.key, it.version, it.effective?.toString(), it.languages) },
        )
}
