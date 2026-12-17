package bg.taxfiller.conversation.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What a client is asked to rate (AF43): a filed job, or a firm member's reply in the client chat. */
object FeedbackKinds {
    const val JOB = "job"
    const val MESSAGE = "message"

    /** The rating may be changed for 7 days after it was first given (`feedback_closed` after). */
    val CHANGE_WINDOW: Duration = Duration.ofDays(7)

    /** A request nobody answered is no longer shown after 14 days. */
    val PENDING_WINDOW: Duration = Duration.ofDays(14)

    const val MIN_SCORE = 1
    const val MAX_SCORE = 5
    const val MAX_COMMENT = 500
    const val SEALED_TYPE = "feedback"
    const val COMMENT = "comment"
}

/**
 * One request for a rating and its answer. [contactSub] is the portal contact's account id; [memberSub] the job's
 * preparer or the reply's author (null when none), the member the rating is for. [score] is null until rated;
 * [ratedAt] is the first rating (it starts the 7 days), [changedAt] the latest. The comment is sealed, not here.
 */
data class Feedback(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val contactSub: String,
    val kind: String,
    val subjectId: UUID,
    val memberSub: String?,
    val requestedAt: Instant,
    val score: Int? = null,
    val ratedAt: Instant? = null,
    val changedAt: Instant? = null,
) {
    /** Until when the rating may still be changed; null before the first rating. */
    val changeableUntil: Instant? get() = ratedAt?.plus(FeedbackKinds.CHANGE_WINDOW)
}

/** A request with the comment opened (only the contact who wrote it sees it). */
data class FeedbackView(
    val feedback: Feedback,
    val comment: String?,
)

/** What a portal contact is shown: the request to answer now (at most one a day) and the latest answer still open to change. */
data class FeedbackPromptView(
    val pending: FeedbackView?,
    val recent: FeedbackView?,
)

/** The rating a contact gives. */
data class FeedbackAnswer(
    val score: Int,
    val comment: String?,
)

/** What `conversation.feedback.rated.v1` names. */
data class FeedbackFacts(
    val feedback: Feedback,
    val score: Int,
)

/** 409 `feedback_closed`: the 7 days to change a rating are over. */
class FeedbackClosedException : ProblemException(HttpStatus.CONFLICT, "feedback_closed", "The rating can no longer be changed")
