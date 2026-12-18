package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.model.LegalRefusal
import bg.taxfiller.identity.model.LegalRefusedException
import bg.taxfiller.identity.model.LegalText
import org.springframework.stereotype.Service
import java.util.Locale

/**
 * The legal documents in force (V05), as packaged from docs/legal. The language is the one asked for in `lang`; without
 * it, the best supported match of `Accept-Language`; without a match, the default (the first of versions.yaml, `bg`).
 */
@Service
class LegalDocumentService(
    private val catalogue: LegalCatalogue,
) {
    fun documents(): List<LegalDocument> = catalogue.documents()

    /** The languages every document exists in, the default first. */
    fun languages(): List<String> = catalogue.languages()

    fun text(
        key: String,
        lang: String?,
        acceptLanguage: String?,
    ): LegalText {
        catalogue.document(key) ?: throw LegalRefusedException(LegalRefusal.UNKNOWN_DOCUMENT)
        val language = if (lang != null) lang.lowercase(Locale.ROOT) else negotiated(acceptLanguage)
        return catalogue.text(key, language) ?: throw LegalRefusedException(LegalRefusal.UNKNOWN_LANGUAGE)
    }

    /** The best supported language of an `Accept-Language` header; a missing or malformed header gets the default. */
    private fun negotiated(header: String?): String {
        val supported = catalogue.languages()
        if (header.isNullOrBlank()) return supported.first()
        val ranges = runCatching { Locale.LanguageRange.parse(header) }.getOrNull() ?: return supported.first()
        return Locale.lookupTag(ranges, supported) ?: supported.first()
    }
}
