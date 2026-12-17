package bg.taxfiller.identity.model

import bg.taxfiller.identity.entity.ConsentRecordEntity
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
 * account ([withdrawable]).
 */
data class ConsentPurpose(
    val key: String,
    val currentVersion: String,
    val required: Boolean,
    val withdrawable: Boolean,
)

/** The state of one purpose for one account: its newest decision, if any. */
data class ConsentStatus(
    val purpose: ConsentPurpose,
    val latest: ConsentRecordEntity?,
) {
    /** A required purpose whose newest decision is not a consent to the current version. */
    val requiresAcceptance: Boolean
        get() =
            purpose.required &&
                (latest == null || latest.decision != ConsentDecision.GIVEN.wire || latest.version != purpose.currentVersion)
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
