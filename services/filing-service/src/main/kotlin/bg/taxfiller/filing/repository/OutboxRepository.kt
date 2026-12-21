package bg.taxfiller.filing.repository

import bg.taxfiller.filing.entity.OutboxRow
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Storage of the transactional outbox. */
interface OutboxRepository {
    /** Joins the caller's transaction: the row exists only if that transaction commits. */
    fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    )

    /**
     * As [add], but a row with [id] already there is left as it is (false): for a command whose id is derived from the
     * event that caused it, so a redelivered event writes it once.
     */
    fun addOnce(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ): Boolean

    /** Due, unpublished rows in creation order, locked so two relays never take the same row. Call inside a transaction. */
    fun claimDue(
        now: Instant,
        limit: Int,
    ): List<OutboxRow>

    fun markPublished(
        id: UUID,
        at: Instant,
    )

    fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    )

    fun purgePublishedBefore(cutoff: Instant): Int
}

@Repository
class JdbcOutboxRepository(
    private val jdbc: JdbcClient,
) : OutboxRepository {
    override fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ) {
        jdbc
            .sql("insert into outbox_event (id, subject, payload, created_at, next_attempt_at) values (?, ?, ?::jsonb, ?, ?)")
            .params(id, subject, payloadJson, Timestamp.from(createdAt), Timestamp.from(createdAt))
            .update()
    }

    override fun addOnce(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into outbox_event (id, subject, payload, created_at, next_attempt_at) values (?, ?, ?::jsonb, ?, ?)
                on conflict (id) do nothing
                """.trimIndent(),
            ).params(id, subject, payloadJson, Timestamp.from(createdAt), Timestamp.from(createdAt))
            .update() == 1

    override fun claimDue(
        now: Instant,
        limit: Int,
    ): List<OutboxRow> =
        jdbc
            .sql(
                """
                select id, subject, payload::text as payload, attempts from outbox_event
                 where published_at is null and next_attempt_at <= ?
                 order by created_at, id
                 limit ? for update skip locked
                """.trimIndent(),
            ).params(Timestamp.from(now), limit)
            .query { rs, _ ->
                OutboxRow(rs.getObject("id", UUID::class.java), rs.getString("subject"), rs.getString("payload"), rs.getInt("attempts"))
            }.list()

    override fun markPublished(
        id: UUID,
        at: Instant,
    ) {
        jdbc.sql("update outbox_event set published_at = ? where id = ?").params(Timestamp.from(at), id).update()
    }

    override fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    ) {
        jdbc
            .sql("update outbox_event set attempts = ?, next_attempt_at = ? where id = ?")
            .params(attempts, Timestamp.from(nextAttemptAt), id)
            .update()
    }

    override fun purgePublishedBefore(cutoff: Instant): Int =
        jdbc.sql("delete from outbox_event where published_at is not null and published_at < ?").param(Timestamp.from(cutoff)).update()
}
