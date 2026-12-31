package bg.taxfiller.identity.model

import java.time.LocalDate

/**
 * One legal document in force (V05), from docs/legal/versions.yaml: its [key] in the URL (`terms`, `privacy`, ...), the
 * file name without the language suffix, the [version] a consent records and the date it is in force from (null while it
 * is a draft).
 *
 * V07: [material] says whether this version changes what people agreed to, and with it only whether acceptance is asked
 * again. A material version asks everyone again; a version that is not material lists in [stillAccepted] the earlier
 * versions whose acceptance still counts. [changes] is the short "what changed" per language that the app shows (empty
 * while none is written).
 */
data class LegalDocument(
    val key: String,
    val file: String,
    val version: String,
    val effective: LocalDate?,
    val languages: List<String>,
    val material: Boolean = true,
    val stillAccepted: List<String> = emptyList(),
    val changes: Map<String, String> = emptyMap(),
) {
    /** Whether an acceptance of [accepted] counts for this version: the version itself, or one it still accepts. */
    fun accepts(accepted: String): Boolean = accepted == version || accepted in stillAccepted

    /**
     * Whether a new version is announced by e-mail: every version of the general terms, because the law wants notice of
     * every change of them (ЗЗП чл. 147б, ал. 1); of another document only a material one.
     */
    val announced: Boolean get() = material || key == TERMS

    /** How many days before it applies a reader must have been told: 30 for the accountant documents (their 1.3), else 14. */
    val noticeDays: Long get() = if (key in ACCOUNTANT_DOCUMENTS) NoticePeriod.ACCOUNTANT_DAYS else NoticePeriod.MIN_DAYS

    companion object {
        /** The key of the general terms (docs/legal/versions.yaml). */
        const val TERMS = "terms"

        /** V46: the terms for accountants and firms. */
        const val ACCOUNTANT_TERMS = "accountant-terms"

        /** V46: the contract of Art. 28 GDPR with a firm. */
        const val DATA_PROCESSING_ADDENDUM = "data-processing-addendum"

        /** V46: the documents a firm accepts through a partner; an individual accountant accepts the first. */
        val ACCOUNTANT_DOCUMENTS = listOf(ACCOUNTANT_TERMS, DATA_PROCESSING_ADDENDUM)
    }
}

/**
 * V16 (ЗЗП чл. 147б; terms 1.5): a new version of a legal document applies to an account no sooner than [MIN_DAYS]
 * days after that account was told by e-mail (`terms_changed`). The rule covers every version that is announced
 * ([LegalDocument.announced]). An account told late gets the later day, in the e-mail and in the app's notice.
 *
 * Applying and being asked to accept are two days for the terms: whoever accepted earlier terms has one calendar month from
 * the notice to end the contract or stay on the old terms (ал. 2 and 3), and is not asked before it has passed
 * ([termsAskedFrom]). The privacy notice is asked from the day it applies.
 */
object NoticePeriod {
    const val MIN_DAYS = 14L

    /** V46: the accountant terms and the data processing addendum are announced at least 30 days ahead (accountant terms 1.3). */
    const val ACCOUNTANT_DAYS = 30L

    /** The day the version applies to an account told on [noticedOn] (null: not told, the version's own date), [days] later at the soonest. */
    fun appliesOn(
        effective: LocalDate,
        noticedOn: LocalDate?,
        days: Long = MIN_DAYS,
    ): LocalDate {
        val earliest = noticedOn?.plusDays(days) ?: return effective
        return if (earliest.isAfter(effective)) earliest else effective
    }

    /**
     * The first day an account that accepted earlier terms is asked to accept new ones: the day after the calendar month from
     * [noticedOn] (told on 31 January: the month ends on the last day of February), or the day they apply if that is later.
     * With no e-mail on record the app is the first to tell, at the latest on the version's own date: the month counts from it.
     */
    fun termsAskedFrom(
        effective: LocalDate,
        noticedOn: LocalDate?,
    ): LocalDate {
        val afterMonth = (noticedOn ?: effective).plusMonths(1).plusDays(1)
        return maxOf(afterMonth, appliesOn(effective, noticedOn))
    }
}

/** The Markdown of one document in one language, as packaged; [etag] changes with the version. */
data class LegalText(
    val document: LegalDocument,
    val language: String,
    val markdown: String,
) {
    /** A strong validator: the same document, language and version are the same bytes (they are packaged at build time). */
    val etag: String get() = "\"${document.key}-$language-${document.version}\""
}

/** The packaged legal documents (V05): the one source of the version served and of the version a consent records. */
interface LegalCatalogue {
    /** The languages every document exists in, the first being the default. */
    fun languages(): List<String>

    /** Every document, in the order of versions.yaml. */
    fun documents(): List<LegalDocument>

    fun document(key: String): LegalDocument? = documents().firstOrNull { it.key == key }

    /** The text of [key] in [language], or null when either is unknown. */
    fun text(
        key: String,
        language: String,
    ): LegalText?
}

/** A loaded catalogue: [texts] keyed by document key and language. */
class LoadedLegalCatalogue(
    private val languages: List<String>,
    private val documents: List<LegalDocument>,
    private val texts: Map<Pair<String, String>, String>,
) : LegalCatalogue {
    override fun languages(): List<String> = languages

    override fun documents(): List<LegalDocument> = documents

    override fun text(
        key: String,
        language: String,
    ): LegalText? {
        val document = document(key) ?: return null
        val markdown = texts[key to language] ?: return null
        return LegalText(document, language, markdown)
    }
}

/** Why a legal text cannot be served. */
enum class LegalRefusal {
    UNKNOWN_DOCUMENT,
    UNKNOWN_LANGUAGE,
}

/** Thrown by the legal document service; the controller turns [reason] into a 404 problem. */
class LegalRefusedException(
    val reason: LegalRefusal,
) : RuntimeException("legal text refused: $reason")
