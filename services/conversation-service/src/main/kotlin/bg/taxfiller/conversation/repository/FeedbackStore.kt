package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.model.Feedback
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Requests for a rating and the one-prompt-a-day book (AF43), read and written in the caller's firm transaction. */
interface FeedbackStore {
    /**
     * Stores a request; false when the contact has one for the same job or message already. With [oneOpenPerKind] a
     * contact who still has an unanswered request of the same kind from the last 24 hours gets no second one.
     */
    fun request(
        feedback: Feedback,
        oneOpenPerKind: Boolean,
    ): Boolean

    /** The request [id], locked for this transaction. */
    fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): Feedback?

    /** Records the score and the times of an answer. */
    fun answer(feedback: Feedback)

    /** The request the contact was shown on [day] (the day's one prompt), if any. */
    fun promptOf(
        firmId: UUID,
        contactSub: String,
        day: LocalDate,
    ): Feedback?

    /** The contact's newest unanswered request made since [since]. */
    fun newestPending(
        firmId: UUID,
        contactSub: String,
        since: Instant,
    ): Feedback?

    /** The contact's most recently answered request first rated since [since]. */
    fun latestAnswered(
        firmId: UUID,
        contactSub: String,
        since: Instant,
    ): Feedback?

    /** Books [feedbackId] as the contact's prompt of [day]. */
    fun markPrompted(
        firmId: UUID,
        contactSub: String,
        day: LocalDate,
        feedbackId: UUID,
    )
}

class JdbcFeedbackStore(
    private val jdbc: JdbcClient,
) : FeedbackStore {
    override fun request(
        feedback: Feedback,
        oneOpenPerKind: Boolean,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into feedback (id, firm_id, client_id, contact_sub, kind, subject_id, member_sub, requested_at)
                select cast(:id as uuid), cast(:firm as uuid), cast(:client as uuid), cast(:contact as text), cast(:kind as text),
                       cast(:subject as uuid), cast(:member as text), cast(:at as timestamptz)
                where not (cast(:one as boolean) and exists (
                    select 1 from feedback f where f.firm_id = cast(:firm as uuid) and f.contact_sub = cast(:contact as text)
                        and f.kind = cast(:kind as text) and f.score is null
                        and f.requested_at > cast(:at as timestamptz) - interval '24 hours'))
                on conflict (firm_id, kind, subject_id, contact_sub) do nothing
                """.trimIndent(),
            ).param("id", feedback.id)
            .param("firm", feedback.firmId)
            .param("client", feedback.clientId)
            .param("contact", feedback.contactSub)
            .param("kind", feedback.kind)
            .param("subject", feedback.subjectId)
            .param("member", feedback.memberSub)
            .param("at", Timestamp.from(feedback.requestedAt))
            .param("one", oneOpenPerKind)
            .update() > 0

    override fun findForUpdate(
        firmId: UUID,
        id: UUID,
    ): Feedback? =
        jdbc
            .sql("select * from feedback where firm_id = :firm and id = :id for update")
            .param("firm", firmId)
            .param("id", id)
            .query(::row)
            .optional()
            .orElse(null)

    override fun answer(feedback: Feedback) {
        jdbc
            .sql("update feedback set score = :score, rated_at = :rated, changed_at = :changed where firm_id = :firm and id = :id")
            .param("score", feedback.score)
            .param("rated", feedback.ratedAt?.let(Timestamp::from))
            .param("changed", feedback.changedAt?.let(Timestamp::from))
            .param("firm", feedback.firmId)
            .param("id", feedback.id)
            .update()
    }

    override fun promptOf(
        firmId: UUID,
        contactSub: String,
        day: LocalDate,
    ): Feedback? =
        jdbc
            .sql(
                """
                select f.* from feedback f join feedback_prompt_day d on d.firm_id = f.firm_id and d.feedback_id = f.id
                where d.firm_id = :firm and d.contact_sub = :contact and d.day = :day
                """.trimIndent(),
            ).param("firm", firmId)
            .param("contact", contactSub)
            .param("day", day)
            .query(::row)
            .optional()
            .orElse(null)

    override fun newestPending(
        firmId: UUID,
        contactSub: String,
        since: Instant,
    ): Feedback? =
        jdbc
            .sql(
                """
                select * from feedback where firm_id = :firm and contact_sub = :contact and score is null and requested_at >= :since
                order by requested_at desc, id limit 1
                """.trimIndent(),
            ).param("firm", firmId)
            .param("contact", contactSub)
            .param("since", Timestamp.from(since))
            .query(::row)
            .optional()
            .orElse(null)

    override fun latestAnswered(
        firmId: UUID,
        contactSub: String,
        since: Instant,
    ): Feedback? =
        jdbc
            .sql(
                """
                select * from feedback where firm_id = :firm and contact_sub = :contact and score is not null and rated_at >= :since
                order by changed_at desc, id limit 1
                """.trimIndent(),
            ).param("firm", firmId)
            .param("contact", contactSub)
            .param("since", Timestamp.from(since))
            .query(::row)
            .optional()
            .orElse(null)

    override fun markPrompted(
        firmId: UUID,
        contactSub: String,
        day: LocalDate,
        feedbackId: UUID,
    ) {
        jdbc
            .sql(
                """
                insert into feedback_prompt_day (firm_id, contact_sub, day, feedback_id) values (:firm, :contact, :day, :id)
                on conflict (firm_id, contact_sub, day) do nothing
                """.trimIndent(),
            ).param("firm", firmId)
            .param("contact", contactSub)
            .param("day", day)
            .param("id", feedbackId)
            .update()
    }

    @Suppress("UNUSED_PARAMETER")
    private fun row(
        rs: ResultSet,
        index: Int,
    ): Feedback =
        Feedback(
            rs.getObject("id", UUID::class.java),
            rs.getObject("firm_id", UUID::class.java),
            rs.getObject("client_id", UUID::class.java),
            rs.getString("contact_sub"),
            rs.getString("kind"),
            rs.getObject("subject_id", UUID::class.java),
            rs.getString("member_sub"),
            rs.getTimestamp("requested_at").toInstant(),
            rs.getInt("score").takeUnless { rs.wasNull() },
            rs.getTimestamp("rated_at")?.toInstant(),
            rs.getTimestamp("changed_at")?.toInstant(),
        )
}
