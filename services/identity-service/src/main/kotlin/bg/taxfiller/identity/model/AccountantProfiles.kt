package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/** Where an accountant's verification stands (N01). Only [VERIFIED] goes with the ACCOUNTANT role. */
enum class AccountantStatus(
    val code: String,
) {
    PENDING("pending"),
    VERIFIED("verified"),
    REJECTED("rejected"),
    SUSPENDED("suspended"),
    ;

    companion object {
        fun of(code: String): AccountantStatus = entries.first { it.code == code }

        fun parse(code: String): AccountantStatus? = entries.firstOrNull { it.code == code }
    }
}

/**
 * Why staff decided as they did: a closed list, so no free text (and no personal data) is stored. [staffChoice]: may be
 * named by staff on a reject or a suspend; the others are set by the system (`migrated`, `role_removed`), by an
 * approval (`documents_ok`) or by the person's own downgrade (`downgraded_by_user`, AC02).
 */
enum class AccountantDecisionReason(
    val code: String,
    val staffChoice: Boolean,
) {
    MIGRATED("migrated", false),
    DOCUMENTS_OK("documents_ok", false),
    REGISTRATION_NOT_FOUND("registration_not_found", true),
    IDENTITY_MISMATCH("identity_mismatch", true),
    NOT_AN_ACCOUNTANT("not_an_accountant", true),
    INCOMPLETE("incomplete", true),
    MISCONDUCT("misconduct", true),
    REQUESTED_BY_USER("requested_by_user", true),
    ROLE_REMOVED("role_removed", false),
    OTHER("other", true),

    /** The person went back to a personal account themselves (AC02); they may send a new request later. */
    DOWNGRADED_BY_USER("downgraded_by_user", false),
    ;

    companion object {
        fun of(code: String): AccountantDecisionReason = entries.first { it.code == code }

        /** A reason staff may give, or null for an unknown or system-only code. */
        fun staffChoice(code: String): AccountantDecisionReason? = entries.firstOrNull { it.code == code && it.staffChoice }
    }
}

/** What a person submits to be verified as an accountant. */
data class AccountantApplication(
    val displayName: String,
    val registrationNumber: String?,
)

/** One accountant profile and the last decision on it. */
data class AccountantProfile(
    val userId: UUID,
    val application: AccountantApplication,
    val status: AccountantStatus,
    val submittedAt: Instant,
    val decidedBy: UUID?,
    val decidedAt: Instant?,
    val reason: AccountantDecisionReason?,
)

/** A staff decision as the service records it. */
data class AccountantDecision(
    val status: AccountantStatus,
    val decidedBy: UUID?,
    val at: Instant,
    val reason: AccountantDecisionReason,
)

/** A profile in the staff queue, with the account's address so staff can tell people apart. */
data class AccountantQueueEntry(
    val profile: AccountantProfile,
    val email: String,
)
