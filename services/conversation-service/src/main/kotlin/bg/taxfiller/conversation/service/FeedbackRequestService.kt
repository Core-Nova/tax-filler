package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.Feedback
import bg.taxfiller.conversation.model.FeedbackKinds
import bg.taxfiller.conversation.repository.FeedbackStore
import bg.taxfiller.conversation.repository.PortalContacts
import bg.taxfiller.messaging.JobStatusChanged
import java.time.Clock
import java.util.UUID

/** What a feedback request is for: a filed [jobId] of [clientId] (its [memberSub] is the preparer), or a reply [messageId]. */
data class FeedbackSubject(
    val firmId: UUID,
    val clientId: UUID,
    val kind: String,
    val subjectId: UUID,
    val memberSub: String?,
)

/** Makes the requests for a rating (AF43); the chat code and the work event consumer depend on this, not on the store. */
interface FeedbackRequests {
    /** Asks each portal contact of the client group to rate [subject]; nothing for a firm with `firm.feedback` off. */
    fun request(subject: FeedbackSubject)
}

/**
 * Requests for ratings: one per contact of the client group for a job that was filed (`work.job.status_changed.v1`
 * to `filed`) and for a firm member's chat reply, and no more than one per job or message and contact (a job filed
 * again after a reopening asks nobody twice). A contact with an unanswered request for a reply from the last 24 hours
 * gets no second one. Nothing is sent: the contact finds the prompt in the portal, at most one a day
 * ([FeedbackService.prompt]). Runs inside the caller's firm transaction.
 */
class FeedbackRequestService(
    private val store: FeedbackStore,
    private val contacts: PortalContacts,
    private val flags: FeatureFlags,
    private val clock: Clock,
) : FeedbackRequests {
    override fun request(subject: FeedbackSubject) {
        if (!flags.enabled(FeatureFlags.FEEDBACK, subject.firmId.toString(), emptySet())) return
        val now = clock.instant()
        val limited = subject.kind == FeedbackKinds.MESSAGE
        contacts.of(subject.firmId, subject.clientId).forEach { contact ->
            val feedback =
                Feedback(
                    UUID.randomUUID(),
                    subject.firmId,
                    subject.clientId,
                    contact,
                    subject.kind,
                    subject.subjectId,
                    subject.memberSub,
                    now,
                )
            store.request(feedback, oneOpenPerKind = limited)
        }
    }
}

/** work-service's `work.job.status_changed.v1`: a job that moved to `filed` asks its client group's contacts for a rating. */
class FeedbackJobEvents(
    private val requests: FeedbackRequests,
    private val transactions: FirmTransactions,
) {
    fun statusChanged(event: JobStatusChanged) {
        if (event.to != FILED) return
        val subject = FeedbackSubject(event.firmId, event.clientId, FeedbackKinds.JOB, event.jobId, event.preparerId)
        transactions.inFirm(event.firmId) { requests.request(subject) }
    }

    private companion object {
        const val FILED = "filed"
    }
}
