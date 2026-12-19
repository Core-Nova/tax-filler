package bg.taxfiller.conversation.repository

import bg.taxfiller.conversation.model.DeliveryReport
import bg.taxfiller.conversation.model.OutboundRoute
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The provider ids of sent mail (`outbound_message`, V13), written at send time in the mail's firm transaction. */
interface OutboundMessages {
    /** Records that the provider knows mail [mailId] (of [threadId], if a reply) as [providerMessageId]; a repeat (resend) changes nothing. */
    fun remember(
        firmId: UUID,
        providerMessageId: String,
        mailId: UUID,
        threadId: UUID?,
        now: Instant,
    )

    /** The mail of the firm bound in this transaction that the provider knows as one of [providerMessageIds], the first found. */
    fun mailOf(
        firmId: UUID,
        providerMessageIds: List<String>,
    ): UUID?

    /** The newest sent mail of [threadId] in the bound firm. */
    fun newestOfThread(
        firmId: UUID,
        threadId: UUID,
    ): UUID?
}

/** What delivery events read and write: where a provider id leads (no firm bound yet) and the events already applied. */
interface DeliveryEvents {
    /** With no firm bound: the firm and mail of [providerMessageId], through the select-only policy `app.provider_message`. */
    fun route(providerMessageId: String): OutboundRoute?

    /** Claims [report] for [mailId] in its firm: false when its event id was applied before (nothing to do). */
    fun claim(
        firmId: UUID,
        mailId: UUID,
        report: DeliveryReport,
        now: Instant,
    ): Boolean
}

/** [OutboundMessages] and [DeliveryEvents] over JDBC (row-level security on `firm_id` for both tables). */
class JdbcDeliveryStore(
    private val jdbc: JdbcClient,
) : OutboundMessages,
    DeliveryEvents {
    override fun remember(
        firmId: UUID,
        providerMessageId: String,
        mailId: UUID,
        threadId: UUID?,
        now: Instant,
    ) {
        jdbc
            .sql(
                "insert into outbound_message (provider_message_id, firm_id, mail_id, thread_id, created_at) values (?, ?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(providerMessageId, firmId, mailId, threadId, Timestamp.from(now))
            .update()
    }

    override fun mailOf(
        firmId: UUID,
        providerMessageIds: List<String>,
    ): UUID? =
        providerMessageIds.firstNotNullOfOrNull { id ->
            jdbc
                .sql("select mail_id from outbound_message where firm_id = ? and provider_message_id = ?")
                .params(firmId, id)
                .query(UUID::class.java)
                .optional()
                .orElse(null)
        }

    override fun newestOfThread(
        firmId: UUID,
        threadId: UUID,
    ): UUID? =
        jdbc
            .sql(
                "select mail_id from outbound_message where firm_id = ? and thread_id = ? " +
                    "order by created_at desc, provider_message_id limit 1",
            ).params(firmId, threadId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    override fun route(providerMessageId: String): OutboundRoute? {
        jdbc
            .sql("select set_config('app.provider_message', ?, true)")
            .param(providerMessageId)
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id, mail_id from outbound_message where provider_message_id = ?")
            .param(providerMessageId)
            .query { rs, _ -> OutboundRoute(rs.getObject("firm_id", UUID::class.java), rs.getObject("mail_id", UUID::class.java)) }
            .optional()
            .orElse(null)
    }

    override fun claim(
        firmId: UUID,
        mailId: UUID,
        report: DeliveryReport,
        now: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into delivery_event (firm_id, event_id, mail_id, type, occurred_at, received_at) values (?, ?, ?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(firmId, report.eventId, mailId, report.signal.wire, Timestamp.from(report.occurredAt), Timestamp.from(now))
            .update() == 1
}
