package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.model.FirmMailSettings
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Where a recipient address leads: the firm and, for a reply address, the thread. */
data class MailRoute(
    val firmId: UUID,
    val threadId: UUID?,
)

/** AF14 storage: the firm's mail settings, the reply tokens and the Message-IDs per thread. Ids, codes and times only. */
interface FirmMailStore {
    fun settings(firmId: UUID): FirmMailSettings?

    /** Inserts or replaces the firm's row; false when [FirmMailSettings.localPart] or the custom domain is another firm's. */
    fun save(settings: FirmMailSettings): Boolean

    /** The firm whose address has [localPart] (no firm bound: the `app.mail_route` select-only policy). */
    fun firmByLocalPart(localPart: String): UUID?

    /** The firm whose verified custom domain is [domain] (no firm bound: the `app.mail_domain` select-only policy). */
    fun firmByDomain(domain: String): UUID?

    /** The firm and thread of a reply token's hash (no firm bound: the `app.reply_token` select-only policy). */
    fun replyRoute(tokenHash: String): MailRoute?

    fun addReplyToken(
        tokenHash: String,
        firmId: UUID,
        threadId: UUID,
        now: Instant,
    )

    /** The thread a Message-ID belongs to in the firm, if it was seen (in or out). */
    fun threadOf(
        firmId: UUID,
        headerId: String,
    ): UUID?

    /** Records [headerId] for [threadId]; a repeat changes nothing. */
    fun addHeader(
        firmId: UUID,
        headerId: String,
        threadId: UUID,
        direction: String,
        now: Instant,
    )

    /** The thread's Message-IDs, oldest first, at most [limit] (the newest kept), with the newest incoming one last among the incoming. */
    fun headers(
        firmId: UUID,
        threadId: UUID,
        limit: Int,
    ): List<Pair<String, String>>
}

/** [FirmMailStore] over JDBC. */
class JdbcFirmMailStore(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : FirmMailStore {
    override fun settings(firmId: UUID): FirmMailSettings? =
        jdbc
            .sql("select * from firm_mail_settings where firm_id = ?")
            .param(firmId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun save(settings: FirmMailSettings): Boolean =
        try {
            jdbc
                .sql(
                    "insert into firm_mail_settings (firm_id, local_part, display_name, mailbox_id, custom_domain, custom_local_part, " +
                        "domain_status, dkim_selector, checks, checked_at, verified_at, updated_at, updated_by) " +
                        "values (?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?, ?) on conflict (firm_id) do update set " +
                        "local_part = excluded.local_part, display_name = excluded.display_name, mailbox_id = excluded.mailbox_id, " +
                        "custom_domain = excluded.custom_domain, custom_local_part = excluded.custom_local_part, " +
                        "domain_status = excluded.domain_status, dkim_selector = excluded.dkim_selector, checks = excluded.checks, " +
                        "checked_at = excluded.checked_at, verified_at = excluded.verified_at, updated_at = excluded.updated_at, " +
                        "updated_by = excluded.updated_by",
                ).params(
                    settings.firmId,
                    settings.localPart,
                    settings.displayName,
                    settings.mailboxId,
                    settings.customDomain,
                    settings.customLocalPart,
                    settings.domainStatus,
                    settings.dkimSelector,
                    json.writeValueAsString(settings.checks),
                    settings.checkedAt?.let(Timestamp::from),
                    settings.verifiedAt?.let(Timestamp::from),
                    Timestamp.from(settings.updatedAt),
                    settings.updatedBy,
                ).update()
            true
        } catch (_: DuplicateKeyException) {
            false
        }

    override fun firmByLocalPart(localPart: String): UUID? {
        set("app.mail_route", localPart)
        return jdbc
            .sql("select firm_id from firm_mail_settings where local_part = ?")
            .param(localPart)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    override fun firmByDomain(domain: String): UUID? {
        set("app.mail_domain", domain)
        return jdbc
            .sql("select firm_id from firm_mail_settings where custom_domain = ? and domain_status = 'verified'")
            .param(domain)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    override fun replyRoute(tokenHash: String): MailRoute? {
        set("app.reply_token", tokenHash)
        return jdbc
            .sql("select firm_id, thread_id from reply_token where token_hash = ?")
            .param(tokenHash)
            .query { rs, _ -> MailRoute(rs.getObject("firm_id", UUID::class.java), rs.getObject("thread_id", UUID::class.java)) }
            .optional()
            .orElse(null)
    }

    override fun addReplyToken(
        tokenHash: String,
        firmId: UUID,
        threadId: UUID,
        now: Instant,
    ) {
        jdbc
            .sql("insert into reply_token (token_hash, firm_id, thread_id, created_at) values (?, ?, ?, ?) on conflict do nothing")
            .params(tokenHash, firmId, threadId, Timestamp.from(now))
            .update()
    }

    override fun threadOf(
        firmId: UUID,
        headerId: String,
    ): UUID? =
        jdbc
            .sql("select thread_id from mail_header where firm_id = ? and header_id = ?")
            .params(firmId, headerId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    override fun addHeader(
        firmId: UUID,
        headerId: String,
        threadId: UUID,
        direction: String,
        now: Instant,
    ) {
        jdbc
            .sql(
                "insert into mail_header (firm_id, header_id, thread_id, direction, created_at) values (?, ?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(firmId, headerId, threadId, direction, Timestamp.from(now))
            .update()
    }

    override fun headers(
        firmId: UUID,
        threadId: UUID,
        limit: Int,
    ): List<Pair<String, String>> =
        jdbc
            .sql(
                "select header_id, direction from (select header_id, direction, created_at from mail_header " +
                    "where firm_id = ? and thread_id = ? order by created_at desc, header_id limit ?) h order by created_at, header_id",
            ).params(firmId, threadId, limit)
            .query { rs, _ -> rs.getString("header_id") to rs.getString("direction") }
            .list()

    private fun set(
        name: String,
        value: String,
    ) {
        jdbc
            .sql("select set_config(?, ?, true)")
            .params(name, value)
            .query(String::class.java)
            .single()
    }

    private fun row(rs: ResultSet): FirmMailSettings =
        FirmMailSettings(
            firmId = rs.getObject("firm_id", UUID::class.java),
            localPart = rs.getString("local_part"),
            displayName = rs.getString("display_name"),
            mailboxId = rs.getObject("mailbox_id", UUID::class.java),
            customDomain = rs.getString("custom_domain"),
            customLocalPart = rs.getString("custom_local_part"),
            domainStatus = rs.getString("domain_status"),
            dkimSelector = rs.getString("dkim_selector"),
            checkedAt = rs.getTimestamp("checked_at")?.toInstant(),
            verifiedAt = rs.getTimestamp("verified_at")?.toInstant(),
            checks = json.readValue(rs.getString("checks"), CHECKS),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
            updatedBy = rs.getString("updated_by"),
        )

    private companion object {
        val CHECKS = object : TypeReference<Map<String, Boolean>>() {}
    }
}
