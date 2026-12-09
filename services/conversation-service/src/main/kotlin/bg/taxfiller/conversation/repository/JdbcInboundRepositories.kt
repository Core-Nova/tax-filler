package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.entity.InboundMessageRow
import bg.taxfiller.conversation.entity.MailboxTokenRow
import bg.taxfiller.conversation.entity.SealedRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `sealed_content` over JDBC: one sealed JSON object per record, replaced as a whole. */
class JdbcSealedStore(
    private val jdbc: JdbcClient,
) : SealedStore {
    override fun put(row: SealedRow) {
        jdbc
            .sql(
                "insert into sealed_content (firm_id, record_type, record_id, key_id, payload) values (?, ?, ?, ?, ?) " +
                    "on conflict (firm_id, record_type, record_id) do update set key_id = excluded.key_id, payload = excluded.payload",
            ).params(row.firmId, row.recordType, row.recordId, row.keyId, row.payload)
            .update()
    }

    override fun delete(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    ) {
        jdbc
            .sql("delete from sealed_content where firm_id = ? and record_type = ? and record_id = ?")
            .params(firmId, recordType, recordId)
            .update()
    }

    override fun find(
        firmId: UUID,
        recordType: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedRow> {
        if (ids.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select firm_id, record_type, record_id, key_id, payload from sealed_content " +
                    "where firm_id = :firm and record_type = :type and record_id in (:ids)",
            ).param("firm", firmId)
            .param("type", recordType)
            .param("ids", ids.toList())
            .query { rs, _ ->
                SealedRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getString("record_type"),
                    rs.getObject("record_id", UUID::class.java),
                    rs.getString("key_id"),
                    rs.getString("payload"),
                )
            }.list()
            .associateBy { it.recordId }
    }
}

/** `mailbox_token` over JDBC. */
class JdbcMailboxTokens(
    private val jdbc: JdbcClient,
) : MailboxTokens {
    override fun add(row: MailboxTokenRow) {
        jdbc
            .sql("insert into mailbox_token (token_hash, firm_id, mailbox_id) values (?, ?, ?)")
            .params(row.tokenHash, row.firmId, row.mailboxId)
            .update()
    }

    override fun revoke(
        firmId: UUID,
        mailboxId: UUID,
    ) {
        jdbc.sql("delete from mailbox_token where firm_id = ? and mailbox_id = ?").params(firmId, mailboxId).update()
    }

    override fun route(tokenHash: String): MailboxTokenRow? {
        jdbc
            .sql("select set_config('app.inbound_token', ?, true)")
            .param(tokenHash)
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select token_hash, firm_id, mailbox_id from mailbox_token where token_hash = ?")
            .param(tokenHash)
            .query { rs, _ ->
                MailboxTokenRow(
                    rs.getString("token_hash"),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("mailbox_id", UUID::class.java),
                )
            }.optional()
            .orElse(null)
    }
}

/** `inbound_message` over JDBC. */
class JdbcInboundMessages(
    private val jdbc: JdbcClient,
) : InboundMessages {
    override fun find(
        firmId: UUID,
        providerMessageId: String,
    ): InboundMessageRow? =
        jdbc
            .sql(
                "select firm_id, provider_message_id, mailbox_id, thread_id, message_id, triage_item_id, " +
                    "attachments::text as attachments, received_at from inbound_message where firm_id = ? and provider_message_id = ?",
            ).params(firmId, providerMessageId)
            .query { rs, _ ->
                InboundMessageRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getString("provider_message_id"),
                    rs.getObject("mailbox_id", UUID::class.java),
                    rs.getObject("thread_id", UUID::class.java),
                    rs.getObject("message_id", UUID::class.java),
                    rs.getObject("triage_item_id", UUID::class.java),
                    rs.getString("attachments"),
                    rs.getTimestamp("received_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun add(row: InboundMessageRow) {
        jdbc
            .sql(
                "insert into inbound_message (firm_id, provider_message_id, mailbox_id, thread_id, message_id, triage_item_id, " +
                    "attachments, received_at) values (?, ?, ?, ?, ?, ?, cast(? as jsonb), ?)",
            ).params(
                row.firmId,
                row.providerMessageId,
                row.mailboxId,
                row.threadId,
                row.messageId,
                row.triageItemId,
                row.attachments,
                Timestamp.from(row.receivedAt),
            ).update()
    }
}

/** The snooze sweep's cross-firm read of due items (select only, opened by `app.sweep`). */
class JdbcSnoozeSweepReader(
    private val jdbc: JdbcClient,
) : SnoozeSweepReader {
    override fun due(
        now: Instant,
        limit: Int,
    ): List<Pair<UUID, UUID>> {
        jdbc.sql("select set_config('app.sweep', 'snooze', true)").query(String::class.java).single()
        return jdbc
            .sql(
                "select firm_id, id from triage_item where status = 'snoozed' and (data ->> 'snoozedUntil')::timestamptz <= ? " +
                    "order by (data ->> 'snoozedUntil')::timestamptz, id limit ?",
            ).params(Timestamp.from(now), limit)
            .query { rs, _ -> rs.getObject("firm_id", UUID::class.java) to rs.getObject("id", UUID::class.java) }
            .list()
    }
}
