package bg.taxfiller.notification.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Erases the message log of a deleted account and remembers that it did. */
interface ErasureRepository {
    /** True the first time the erasure of [userId] is recorded. */
    fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean

    /** Deletes every message log row addressed to the user; returns how many. */
    fun deleteMessagesOf(userId: UUID): Int
}

class JdbcErasureRepository(
    private val jdbc: JdbcClient,
) : ErasureRepository {
    override fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into erased_user (user_id, erased_at) values (?, ?) on conflict do nothing")
            .params(userId, Timestamp.from(at))
            .update() == 1

    override fun deleteMessagesOf(userId: UUID): Int =
        jdbc.sql("delete from message_log where recipient_user_id = ?").param(userId).update()
}
