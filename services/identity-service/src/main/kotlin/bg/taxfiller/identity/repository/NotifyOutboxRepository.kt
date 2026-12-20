package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset

/** The `notify.*` rows of the identity outbox (`outbox_event`), seen by the cleanup that drops their address and link (OP21). */
interface NotifyOutboxRepository {
    /**
     * Replaces the payload of every row whose subject starts with [subjectPrefix] and that was published at or before
     * [publishedBy] with `{}`; returns how many rows changed. Unpublished rows and other subjects are left alone, and the row
     * itself (id, subject, timestamps, attempts) stays for the outbox's own purge.
     */
    fun blankPublished(
        subjectPrefix: String,
        publishedBy: Instant,
    ): Int
}

/** [NotifyOutboxRepository] on the table `libs/messaging`'s `JdbcOutboxStore` writes (created by `V4__account_erasure.sql`). */
class JdbcNotifyOutboxRepository(
    private val jdbc: JdbcClient,
) : NotifyOutboxRepository {
    override fun blankPublished(
        subjectPrefix: String,
        publishedBy: Instant,
    ): Int =
        jdbc
            .sql(
                "update outbox_event set payload = '{}'::jsonb " +
                    "where published_at is not null and published_at <= ? and left(subject, ?) = ? and payload <> '{}'::jsonb",
            ).params(OffsetDateTime.ofInstant(publishedBy, ZoneOffset.UTC), subjectPrefix.length, subjectPrefix)
            .update()
}
