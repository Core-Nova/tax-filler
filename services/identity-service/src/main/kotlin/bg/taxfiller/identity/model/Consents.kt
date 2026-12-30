package bg.taxfiller.identity.model

import bg.taxfiller.identity.entity.ConsentRecordEntity
import java.time.LocalDate
import java.util.UUID

/** A decision on one consent purpose. */
enum class ConsentDecision(
    val wire: String,
) {
    GIVEN("given"),
    WITHDRAWN("withdrawn"),
    ;

    companion object {
        fun fromWire(value: String): ConsentDecision? = entries.firstOrNull { it.wire == value }
    }
}

/** Where a decision was made: the web app (and identity's own pages) or the phone app. */
enum class ConsentChannel(
    val wire: String,
) {
    WEB("web"),
    APP("app"),
    ;

    companion object {
        /** Unknown or missing values count as the web, the channel that needs no client header. */
        fun fromWire(value: String?): ConsentChannel = entries.firstOrNull { it.wire == value } ?: WEB
    }
}

/**
 * One purpose the account can decide on, from configuration (`taxfiller.identity.consents.purposes`): the version of
 * its current document, whether the service needs it ([required]) and whether it can be withdrawn without deleting the
 * account ([withdrawable]). [document] is the legal document it names (V05), null for a purpose with its own version.
 */
data class ConsentPurpose(
    val key: String,
    val currentVersion: String,
    val required: Boolean,
    val withdrawable: Boolean,
    val document: LegalDocument? = null,
) {
    /** Whether a consent to [version] counts for the version in force (V07: itself, or an earlier one it still accepts). */
    fun accepts(version: String): Boolean = document?.accepts(version) ?: (version == currentVersion)
}

/**
 * The state of one purpose for one account on [today] (Europe/Sofia): its newest decision, if any.
 *
 * V07: a required purpose asks for acceptance when the newest decision is not a consent that counts for the version in
 * force. Until the day a new version applies ([LegalDocument.effective]) someone who consented to an earlier version is
 * not asked yet: they are told by e-mail 14 days before, and asked at the first sign-in from that day. V16: an account told
 * later than that is asked no sooner than 14 days after its e-mail ([noticedOn], [NoticePeriod]). New terms are asked for
 * only after the reader's month to answer the change ([NoticePeriod.termsAskedFrom]).
 */
data class ConsentStatus(
    val purpose: ConsentPurpose,
    val latest: ConsentRecordEntity?,
    val today: LocalDate,
    /** V16: the day this account was told about the version in force by e-mail, if it was ([NoticePeriod]). */
    val noticedOn: LocalDate? = null,
) {
    val requiresAcceptance: Boolean
        get() = purpose.required && !acceptedNow() && !notAskedYet()

    /** The day the version in force applies to this account, the day its e-mail names; null while it is a draft. */
    val appliesOn: LocalDate?
        get() = purpose.document?.effective?.let { NoticePeriod.appliesOn(it, noticedOn) }

    private fun given(): Boolean = latest?.decision == ConsentDecision.GIVEN.wire

    private fun acceptedNow(): Boolean = latest?.let { given() && purpose.accepts(it.version) } ?: false

    /** Someone who accepted an earlier version, before the day they are asked for the new one. */
    private fun notAskedYet(): Boolean {
        val document = purpose.document ?: return false
        val effective = document.effective ?: return false
        val from =
            if (document.key == LegalDocument.TERMS) {
                NoticePeriod.termsAskedFrom(effective, noticedOn)
            } else {
                NoticePeriod.appliesOn(effective, noticedOn)
            }
        return given() && today.isBefore(from)
    }
}

/** The consents of one account: every configured purpose with its state, and the whole history, newest first. */
data class ConsentOverview(
    val purposes: List<ConsentStatus>,
    val history: List<ConsentRecordEntity>,
) {
    val requiresAcceptance: Boolean get() = purposes.any { it.requiresAcceptance }
}

/** Why a consent decision is refused. */
enum class ConsentRefusal {
    UNKNOWN_PURPOSE,
    OUTDATED_VERSION,
    WITHDRAWAL_NOT_ALLOWED,
    USER_NOT_FOUND,
}

/** Thrown by the consent service; the controller turns [reason] into a problem answer. */
class ConsentRefusedException(
    val reason: ConsentRefusal,
) : RuntimeException("consent refused: $reason")

/** The configured consent purposes, in a stable order (required ones first, then by key). */
fun interface ConsentCatalogue {
    fun purposes(): List<ConsentPurpose>
}

/** Records the consents a sign-up accepted; lets the account code outside the service layer record them (D15). */
fun interface SignUpConsentRecorder {
    fun acceptAtSignUp(
        userId: UUID,
        channel: ConsentChannel,
    )
}

/**
 * V15: the versions of the terms and the privacy notice one account accepted (its newest decision on each is a consent),
 * named in the verification e-mail with a link to each text. [termsDocument] and [privacyDocument] are the legal document
 * keys (`/legal/<key>` in the web app).
 */
data class AcceptedLegalVersions(
    val termsDocument: String,
    val termsVersion: String,
    val privacyDocument: String,
    val privacyVersion: String,
)

/** Reads what an account accepted (V15); null when either document has no consent on record (old data, or withdrawn). */
fun interface AcceptedVersionsReader {
    fun acceptedVersions(userId: UUID): AcceptedLegalVersions?
}

/** What account creation needs of the consents: record the sign-up's acceptance and read it back for the verification e-mail. */
interface SignUpConsents :
    SignUpConsentRecorder,
    AcceptedVersionsReader
