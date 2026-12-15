package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.model.MessageStatus
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** PostgreSQL implementation of [MessageLogRepository]. */
class JdbcMessageLogRepository(
    private val jdbc: JdbcClient,
) : MessageLogRepository,
    MessageLogExportRepository {
    override fun insertIfAbsent(entry: MessageLogEntity): Boolean =
        jdbc
            .sql(
                """
                insert into message_log
                    (message_id, template, locale, recipient_user_id, status, reason, attempts, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, 0, ?, ?)
                on conflict (message_id) do nothing
                """.trimIndent(),
            ).params(
                entry.messageId,
                entry.template,
                entry.locale,
                entry.recipientUserId,
                entry.status,
                entry.reason,
                utc(entry.createdAt),
                utc(entry.updatedAt),
            ).update() == 1

    override fun statusOf(messageId: String): MessageStatus? = find(messageId)?.let { MessageStatus.fromCode(it.status) }

    override fun find(messageId: String): MessageLogEntity? =
        jdbc
            .sql("select * from message_log where message_id = ?")
            .param(messageId)
            .query(::map)
            .optional()
            .orElse(null)

    override fun recipientOfProvider(providerId: String): UUID? =
        jdbc
            .sql("select recipient_user_id from message_log where provider_id = ? limit 1")
            .param(providerId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    override fun claim(
        messageId: String,
        now: Instant,
        until: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update message_log set attempts = attempts + 1, updated_at = ?, claimed_until = ?
                 where message_id = ? and status in ('pending', 'failed') and (claimed_until is null or claimed_until <= ?)
                """.trimIndent(),
            ).params(utc(now), utc(until), messageId, utc(now))
            .update() == 1

    override fun release(messageId: String) {
        jdbc.sql("update message_log set claimed_until = null where message_id = ?").param(messageId).update()
    }

    override fun finish(
        messageId: String,
        status: MessageStatus,
        detail: Outcome,
        now: Instant,
    ) {
        jdbc
            .sql(
                "update message_log set status = ?, provider_id = ?, failure = ?, updated_at = ?, claimed_until = null where message_id = ?",
            ).params(status.code, detail.providerId, detail.failure, utc(now), messageId)
            .update()
    }

    override fun listForUser(userId: UUID): List<MessageLogEntity> =
        jdbc
            .sql("select * from message_log where recipient_user_id = ? order by created_at, message_id")
            .param(userId)
            .query(::map)
            .list()

    private fun utc(instant: Instant): OffsetDateTime = OffsetDateTime.ofInstant(instant, ZoneOffset.UTC)

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = MessageLogEntity(
        messageId = rs.getString("message_id"),
        template = rs.getString("template"),
        locale = rs.getString("locale"),
        recipientUserId = rs.getObject("recipient_user_id", UUID::class.java),
        status = rs.getString("status"),
        reason = rs.getString("reason"),
        failure = rs.getString("failure"),
        providerId = rs.getString("provider_id"),
        attempts = rs.getInt("attempts"),
        createdAt = rs.getTimestamp("created_at").toInstant(),
        updatedAt = rs.getTimestamp("updated_at").toInstant(),
    )
}
