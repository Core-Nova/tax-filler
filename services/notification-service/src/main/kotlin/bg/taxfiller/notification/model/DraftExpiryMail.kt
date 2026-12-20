package bg.taxfiller.notification.model

import java.time.LocalDate
import java.util.UUID

/**
 * V17: filing-service's `case.draft_expiring` as this service needs it: ids and the first day the owner's unfinished return
 * may be deleted. One mail per event ([messageId]), so a redelivered event sends nothing more.
 */
data class DraftExpiryMail(
    val eventId: UUID,
    val caseId: UUID,
    val taxpayerId: UUID,
    val deleteOn: LocalDate,
) {
    val messageId: String get() = "$TEMPLATE-$eventId"

    companion object {
        const val SUBJECT = "case.draft_expiring"
        const val TEMPLATE = "draft_deletion_warning"

        /** The durable consumer of [SUBJECT] on the FILING stream. */
        const val DURABLE = "notification-case-draft-expiring"

        /** The web app's return page: any change keeps the return. */
        const val PATH = "/return"
    }
}

/** What became of one warning. Codes only. */
enum class DraftExpiryOutcome {
    /** Handed to the e-mail dispatch (sent, or already handled: the message log decides). */
    DISPATCHED,

    /** identity-service says the account has no address (unverified, locked, deleted). */
    NO_ADDRESS,
}
