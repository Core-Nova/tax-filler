package bg.taxfiller.notification.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Erases the data of a deleted account and remembers that it did. */
interface ErasureRepository {
    /** True the first time the erasure of [userId] is recorded. */
    fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean

    /** True when [userId] was erased: nothing may be written for that account again. */
    fun isErased(userId: UUID): Boolean

    /** Deletes every message log row addressed to the user; returns how many. */
    fun deleteMessagesOf(userId: UUID): Int

    /**
     * AX11 and U11 to U13: deletes the user's preferences, channel settings, e-mail preferences, device tokens, delivery
     * records, mutes, "urgent only" and digest choices and the suppression rows that point at the account; returns how many rows.
     */
    fun deleteNotificationDataOf(userId: UUID): Int
}

/** A table that holds a user id and the column it is in. */
data class UserIdColumn(
    val table: String,
    val column: String,
)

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

    override fun isErased(userId: UUID): Boolean =
        jdbc
            .sql("select count(*) from erased_user where user_id = ?")
            .param(userId)
            .query(Int::class.java)
            .single() > 0

    override fun deleteMessagesOf(userId: UUID): Int = delete(MESSAGE_LOG, userId)

    override fun deleteNotificationDataOf(userId: UUID): Int = NOTIFICATION_DATA.sumOf { delete(it, userId) }

    private fun delete(
        target: UserIdColumn,
        userId: UUID,
    ): Int = jdbc.sql("delete from ${target.table} where ${target.column} = ?").param(userId).update()

    companion object {
        private val MESSAGE_LOG = UserIdColumn("message_log", "recipient_user_id")

        private val NOTIFICATION_DATA =
            listOf(
                UserIdColumn("notification_preference", "account_id"),
                UserIdColumn("notification_setting", "account_id"),
                UserIdColumn("device_token", "account_id"),
                UserIdColumn("notification_delivery", "account_id"),
                UserIdColumn("email_preference", "account_id"),
                UserIdColumn("email_suppression", "user_id"),
                UserIdColumn("notification_mute", "account_id"),
                UserIdColumn("notification_firm_mode", "account_id"),
                UserIdColumn("notification_digest", "account_id"),
                UserIdColumn("text_preference", "account_id"),
            )

        /**
         * Every table the erasure empties for a user, with its column. `erased_user` is the marker of the erasure itself
         * (a user id and a time) and stays. A test compares this with the schema, so a new table with a user id fails the
         * build until it is listed here.
         */
        val ERASED_TABLES: List<UserIdColumn> = listOf(MESSAGE_LOG) + NOTIFICATION_DATA
    }
}
