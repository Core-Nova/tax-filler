package bg.taxfiller.billing.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Reminders over JDBC (`invoice_reminder`). */
class JdbcReminderRepository(
    private val jdbc: JdbcClient,
) : ReminderStore {
    override fun sentSince(
        firmId: UUID,
        invoiceId: UUID,
        since: Instant,
    ): List<Instant> =
        jdbc
            .sql("select sent_at from invoice_reminder where firm_id = ? and invoice_id = ? and sent_at >= ? order by sent_at desc")
            .params(firmId, invoiceId, Timestamp.from(since))
            .query { rs, _ -> rs.getTimestamp(1).toInstant() }
            .list()

    override fun add(
        firmId: UUID,
        invoiceId: UUID,
        sentAt: Instant,
        source: String,
    ) {
        jdbc
            .sql("insert into invoice_reminder (id, firm_id, invoice_id, sent_at, source) values (?, ?, ?, ?, ?)")
            .params(UUID.randomUUID(), firmId, invoiceId, Timestamp.from(sentAt), source)
            .update()
    }
}
