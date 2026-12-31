package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.model.LegalDocument
import bg.taxfiller.identity.repository.LegalChangeNoticeRepository

/** Whom the notice job tells about new versions of which [documents] (V46: a new kind of reader is a new class). */
interface NoticeAudience {
    fun documents(): List<LegalDocument>

    /** Up to [limit] accounts still to be told about the version of [document] in force, in id order. */
    fun due(
        document: LegalDocument,
        limit: Int,
    ): List<NoticeRecipientEntity>
}

/** Every account, about the documents of the required consent purposes (V07: the general terms and the privacy notice). */
class ConsentNoticeAudience(
    private val catalogue: ConsentCatalogue,
    private val notices: LegalChangeNoticeRepository,
) : NoticeAudience {
    override fun documents(): List<LegalDocument> = catalogue.purposes().filter { it.required }.mapNotNull { it.document }

    override fun due(
        document: LegalDocument,
        limit: Int,
    ): List<NoticeRecipientEntity> {
        val purpose = catalogue.purposes().firstOrNull { it.required && it.document?.key == document.key } ?: return emptyList()
        return notices.due(purpose.key, document.key, document.version, limit)
    }
}

/**
 * V46: the partners of every firm about the accountant terms and the data processing addendum, and individual accountants
 * about the accountant terms (accountant terms 1.3).
 */
class AccountantNoticeAudience(
    private val legal: LegalCatalogue,
    private val notices: LegalChangeNoticeRepository,
) : NoticeAudience {
    override fun documents(): List<LegalDocument> = LegalDocument.ACCOUNTANT_DOCUMENTS.mapNotNull(legal::document)

    override fun due(
        document: LegalDocument,
        limit: Int,
    ): List<NoticeRecipientEntity> =
        notices.dueForAccountants(document.key, document.version, document.key == LegalDocument.ACCOUNTANT_TERMS, limit)
}
