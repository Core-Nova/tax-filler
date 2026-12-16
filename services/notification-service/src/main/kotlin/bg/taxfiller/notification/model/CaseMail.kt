package bg.taxfiller.notification.model

import java.util.UUID

/**
 * The client e-mails of the individual accountant network, one per filing-service case event: the subject consumed,
 * the template, the app path the button opens and the payload field that names the message (so a redelivered event is
 * the same message). Only these subjects are consumed: no other status change (`case.status_changed`, `case.approved`)
 * sends anything.
 */
enum class CaseMailKind(
    val subject: String,
    val template: String,
    val path: String,
    val messageField: String,
) {
    /** One mail per document request. */
    DOCUMENTS_REQUESTED("case.documents_requested", "documents_requested", "/documents", "requestId"),

    /** One mail per move of the return to the client (`awaiting_client_approval`). */
    AWAITING_APPROVAL("case.awaiting_approval", "return_awaiting_approval", "/approval", "eventId"),
    ;

    /** The durable consumer of [subject] on the FILING stream. */
    val durable: String get() = "notification-" + subject.replace('.', '-').replace('_', '-')
}

/**
 * A case event as this service needs it: ids only. [subjectId] names the message ([CaseMailKind.messageField]).
 */
data class CaseMailEvent(
    val kind: CaseMailKind,
    val subjectId: UUID,
    val caseId: UUID,
    val taxpayerId: UUID,
    val actorId: UUID,
) {
    val messageId: String get() = "${kind.template}-$subjectId"
}

/** What became of one case event. Codes only. */
enum class CaseMailOutcome {
    /** Handed to the e-mail dispatch (sent, or already handled before: the message log decides). */
    DISPATCHED,

    /** The flag `email.accountant_network` is off. */
    FLAG_OFF,

    /** The client did it themself: nobody is told. */
    OWN_ACTION,

    /** identity-service says the account has no address. */
    NO_ADDRESS,
}
