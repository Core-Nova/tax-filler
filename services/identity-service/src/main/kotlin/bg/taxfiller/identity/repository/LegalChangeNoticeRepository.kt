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

    /**
     * V46: up to [limit] accounts to tell about an accountant document, in id order: active partners of a firm that has not
     * accepted [version], and, [withIndividuals], accountants who have not accepted it for themselves (not one whose request
     * was rejected or who went back to a personal account). A partner of several firms is one account, told once.
     */
    fun dueForAccountants(
        document: String,
        version: String,
        withIndividuals: Boolean,
        limit: Int,
    ): List<NoticeRecipientEntity> =
        jdbc
            .sql(DUE_ACCOUNTANTS_SQL)
            .param("document", document)
            .param("version", version)
            .param("individuals", withIndividuals)
            .param("limit", limit)
            .query { rs, _ -> NoticeRecipientEntity(rs.getObject("id", UUID::class.java), rs.getString("email")) }
            .list()

    /**
     * V46: when the firm's partners were told about [document] at [version]: the latest notice to one of its active partners, so
     * the version never applies to the firm before the day any of their e-mails names. Null when none was told.
     */
    fun firmToldAt(
        firmId: UUID,
        document: String,
        version: String,
    ): Instant? =
        jdbc
            .sql(
                """
                select n.notified_at
                  from legal_change_notice n
                  join membership m on m.user_id = n.user_id
                 where m.firm_id = ? and m.status = 'active' and 'partner' = any(m.roles) and n.document = ? and n.version = ?
                 order by n.notified_at desc
                 limit 1
                """.trimIndent(),
            ).params(firmId, document, version)
            .query { rs, _ -> rs.getTimestamp("notified_at").toInstant() }
            .optional()
            .orElse(null)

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

        val DUE_ACCOUNTANTS_SQL =
            """
            select u.id, u.email
              from app_user u
             where u.status <> 'deleted'
               and u.email_verified
               and not exists (select 1 from legal_change_notice n
                                where n.user_id = u.id and n.document = :document and n.version = :version)
               and (exists (select 1 from membership m
                             where m.user_id = u.id and m.status = 'active' and 'partner' = any(m.roles)
                               and not exists (select 1 from legal_acceptance a
                                                where a.firm_id = m.firm_id and a.document = :document and a.version = :version))
                 or (:individuals
                     and exists (select 1 from accountant_profile p
                                  where p.user_id = u.id and p.status <> 'rejected'
                                    and p.decision_reason is distinct from 'downgraded_by_user')
                     and not exists (select 1 from legal_acceptance a
                                      where a.accepted_by = u.id and a.firm_id is null
                                        and a.document = :document and a.version = :version)))
             order by u.id
             limit :limit
            """.trimIndent()
    }
}
