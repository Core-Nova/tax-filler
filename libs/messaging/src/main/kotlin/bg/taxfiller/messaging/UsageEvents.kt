package bg.taxfiller.messaging

import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Account events published by identity-service (contracts/events/usage.md). */
object IdentityEvents {
    const val STREAM = "IDENTITY"
    const val REGISTERED = "user.registered"
    const val VERIFIED = "user.verified"

    /** A sign-in failed. The contract name is login.failed; the subject sits under `user.>` so it travels on this stream. */
    const val LOGIN_FAILED = "user.login_failed"
    val RETENTION: Duration = Duration.ofDays(7)

    val streamSpec = StreamSpec(STREAM, listOf("user.>"), RETENTION)
}

/** Case events published by filing-service (contracts/events/usage.md). */
object CaseEvents {
    const val STREAM = "FILING"
    const val CREATED = "case.created"
    const val ANSWERED = "case.answered"
    const val DOCUMENTS_STARTED = "case.documents_started"
    const val PROPOSAL_CONFIRMED = "case.proposal_confirmed"
    const val REVIEW_OPENED = "case.review_opened"
    const val PREPARED = "case.prepared"

    /** AC08: filing-service, a case was deleted (planned: not published yet; billing frees the client's slot from it). */
    const val DELETED = "case.deleted"

    /** PV11: filing-service, a return was sent to the client for approval (payload ids and version only). */
    const val AWAITING_APPROVAL = "case.awaiting_approval"

    /** PV11: filing-service, the client approved a return in person. */
    const val APPROVED = "case.approved"

    /** N12: filing-service, an accountant acting for the client asked for documents (ids and the item count only). */
    const val DOCUMENTS_REQUESTED = "case.documents_requested"
    val RETENTION: Duration = Duration.ofDays(7)

    val streamSpec = StreamSpec(STREAM, listOf("case.>"), RETENTION)
}

/** Delivery results published by notification-service on the existing NOTIFY stream. */
object NotifyEvents {
    const val SENT = "notify.email.sent"
    const val FAILED = "notify.email.failed"
}

/**
 * Payload of `user.registered` and `user.verified`. [method] (GS12) is how the account was made or verified: `password`
 * (form and e-mail link) or `google`; null in events written before it existed. Never an address.
 */
data class UserEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val userId: UUID,
    val method: String? = null,
)

/** Reason codes of [LoginFailed]. */
object LoginFailureReason {
    const val BAD_CREDENTIALS = "bad_credentials"
    const val LOCKED = "locked"
    const val MFA_FAILED = "mfa_failed"

    /** The account's email address is not verified yet (checked before the password). */
    const val UNVERIFIED = "unverified"
}

/**
 * Payload of `user.login_failed`: [userId] is null when no account matched; never the typed address or password.
 * [method] (GS12): `password` or `google`; null in events written before it existed.
 */
data class LoginFailed(
    val eventId: UUID,
    val occurredAt: Instant,
    val userId: UUID?,
    val reason: String,
    val method: String? = null,
)

/** Payload of `case.created`, `case.answered`, `case.documents_started`, `case.review_opened`, `case.prepared`. */
data class CaseEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
)

/** Payload of `case.proposal_confirmed`: how many fields were confirmed and how many the user changed. No values. */
data class ProposalConfirmed(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val docType: String,
    val fieldsTotal: Int,
    val fieldsCorrected: Int,
)

/** Payload of `notify.email.sent` and `notify.email.failed`: the template only, never the recipient. */
data class EmailDelivery(
    val eventId: UUID,
    val occurredAt: Instant,
    val template: String,
)
