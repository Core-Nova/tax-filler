package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.LegalNoticeEntity
import bg.taxfiller.identity.entity.NoticeRecipientEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * V07: who is still to be told about a new version of a legal document (`legal_change_notice`). An account is due when it
 * is not deleted, its address is verified, its newest decision on [purpose] is not a consent to that version, and it has
 * not been told about the version yet.
 */
@Repository
class LegalChangeNoticeRepository(
    private val jdbc: JdbcClient,
) {
    /** Up to [limit] due accounts, in id order. */
    fun due(
        purpose: String,
        document: String,
        version: String,
        limit: Int,
    ): List<NoticeRecipientEntity> =
        jdbc
            .sql(DUE_SQL)
            .params(document, version, version, purpose, limit)
            .query { rs, _ -> NoticeRecipientEntity(rs.getObject("id", UUID::class.java), rs.getString("email")) }
            .list()

    /** Records that [userId] is told about [document] at [version]; false when another run already did. */
    fun claim(
        userId: UUID,
        document: String,
        version: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into legal_change_notice (user_id, document, version, notified_at) values (?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(userId, document, version, Timestamp.from(at))
            .update() == 1

    /** V16: every notice [userId] was sent, so the version it announced applies to the account no sooner than 14 days after. */
    fun noticesOf(userId: UUID): List<LegalNoticeEntity> =
        jdbc
            .sql("select document, version, notified_at from legal_change_notice where user_id = ?")
            .param(userId)
            .query { rs, _ ->
                LegalNoticeEntity(rs.getString("document"), rs.getString("version"), rs.getTimestamp("notified_at").toInstant())
            }.list()

    private companion object {
        val DUE_SQL =
            """
            select u.id, u.email
              from app_user u
             where u.status <> 'deleted'
               and u.email_verified
               and not exists (select 1 from legal_change_notice n where n.user_id = u.id and n.document = ? and n.version = ?)
               and coalesce((select c.decision = 'given' and c.version = ?
                               from consent_record c
                              where c.user_id = u.id and c.purpose = ?
                              order by c.id desc
                              limit 1), false) = false
             order by u.id
             limit ?
            """.trimIndent()
    }
}
