package bg.taxfiller.notification.model

import bg.taxfiller.messaging.DocumentEvents
import bg.taxfiller.messaging.GrantEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.StreamSpec
import java.util.UUID

/**
 * The events that tell a person something about their own account (O05), one durable consumer each. The approval
 * request is not here: it arrives on the case-mail consumer of filing-service's `case.awaiting_approval`
 * ([CaseMailKind.AWAITING_APPROVAL]), which hands its notice to the same [bg.taxfiller.notification.service.AccountNoticeService].
 */
enum class AccountEventKind(
    val subject: String,
    val stream: StreamSpec,
    val durable: String,
) {
    /** `user.verified`: the address was confirmed or the account was made through Google. */
    VERIFIED(IdentityEvents.VERIFIED, IdentityEvents.streamSpec, "notification-account-verified"),

    /** `document.extracted`: the scanner proposed fields for a document the person uploaded. */
    DOCUMENT_READ("document.extracted", DocumentEvents.streamSpec, "notification-account-document-read"),

    /** `identity.grant.created.v1`: an accountant was given access. Both sides are told. */
    GRANT_CREATED(GrantEvents.CREATED, GrantEvents.streamSpec, "notification-account-grant-created"),

    /** `identity.grant.revoked.v1`: access ended. The side that did not end it is told; both when it expired. */
    GRANT_REVOKED(GrantEvents.REVOKED, GrantEvents.streamSpec, "notification-account-grant-revoked"),
}

/**
 * One notice to one account: the catalogue [key], who gets it and the ids the link needs. [eventId] is the id of the
 * source event (derived from the document when the event has none), so a redelivered event is one notice.
 */
data class AccountNotice(
    val eventId: UUID,
    val key: String,
    val accountId: UUID,
    val refs: Map<String, String> = emptyMap(),
)

/** The catalogue keys the account events use. */
object AccountKeys {
    const val VERIFIED = "account.verified"
    const val DOCUMENT_READ = "document.read"
    const val APPROVAL_REQUESTED = "case.approval_requested"
    const val GRANTED = "delegation.granted"
    const val GRANTED_DELEGATE = "delegation.granted_delegate"
    const val REVOKED = "delegation.revoked"
    const val REVOKED_DELEGATE = "delegation.revoked_delegate"
}
