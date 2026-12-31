package bg.taxfiller.identity.model

import bg.taxfiller.identity.entity.LegalAcceptanceEntity
import java.time.LocalDate

/** A document someone says they accept, at the version they were shown (V46). */
data class AcceptedDocument(
    val document: String,
    val version: String,
)

/** Whom an acceptance binds, and which documents that party needs (V46; accountant terms 1.2 and 1.3, addendum 1.1). */
enum class AcceptanceParty(
    val documents: List<String>,
) {
    /** A firm: the accountant terms and the data processing addendum (Art. 28 GDPR), accepted by a partner for it. */
    FIRM(LegalDocument.ACCOUNTANT_DOCUMENTS),

    /** An individual accountant: the accountant terms. */
    ACCOUNTANT(listOf(LegalDocument.ACCOUNTANT_TERMS)),
}

/**
 * Where one party stands with one [document] on [today] (Europe/Sofia): its newest acceptance, if any. [noticedOn] is the
 * day it was told by e-mail about the version in force; the version applies no sooner than 30 days after it.
 */
data class AcceptanceStatus(
    val document: LegalDocument,
    val latest: LegalAcceptanceEntity?,
    val today: LocalDate,
    val noticedOn: LocalDate? = null,
) {
    /** The day the version in force applies to this party; null while it is a draft. */
    val appliesOn: LocalDate?
        get() = document.effective?.let { NoticePeriod.appliesOn(it, noticedOn, document.noticeDays) }

    /**
     * Whether an acceptance is missing: nothing accepted yet, or only an earlier version that no longer counts and the new
     * one applies already. Accepting sooner is possible at any time.
     */
    val requiresAcceptance: Boolean
        get() = latest == null || !(document.accepts(latest.version) || appliesOn?.let(today::isBefore) == true)
}
