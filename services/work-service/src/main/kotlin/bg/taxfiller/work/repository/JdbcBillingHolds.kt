package bg.taxfiller.work.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The holds billing-service's overdue invoices put on their client groups' new work (`billing_hold`). */
interface BillingHolds {
    /** [invoiceId] of [clientId] holds the client's new work (a repeat changes nothing). */
    fun hold(
        firmId: UUID,
        clientId: UUID,
        invoiceId: UUID,
        at: Instant,
    )

    /** The hold of [invoiceId] goes; returns its client group, or null when it held nothing. */
    fun release(
        firmId: UUID,
        invoiceId: UUID,
    ): UUID?

    /** Whether any invoice holds [clientId]'s new work. */
    fun held(
        firmId: UUID,
        clientId: UUID,
    ): Boolean

    /** The jobs of [clientId] marked `billingHold`. */
    fun heldJobs(
        firmId: UUID,
        clientId: UUID,
    ): List<UUID>
}

class JdbcBillingHolds(
    private val jdbc: JdbcClient,
) : BillingHolds {
    override fun hold(
        firmId: UUID,
        clientId: UUID,
        invoiceId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("insert into billing_hold (firm_id, invoice_id, client_id, since) values (?, ?, ?, ?) on conflict do nothing")
            .params(firmId, invoiceId, clientId, Timestamp.from(at))
            .update()
    }

    override fun release(
        firmId: UUID,
        invoiceId: UUID,
    ): UUID? =
        jdbc
            .sql("delete from billing_hold where firm_id = ? and invoice_id = ? returning client_id")
            .params(firmId, invoiceId)
            .query { rs, _ -> rs.getObject("client_id", UUID::class.java) }
            .optional()
            .orElse(null)

    override fun held(
        firmId: UUID,
        clientId: UUID,
    ): Boolean =
        jdbc
            .sql("select count(*) from billing_hold where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(Int::class.java)
            .single() > 0

    override fun heldJobs(
        firmId: UUID,
        clientId: UUID,
    ): List<UUID> =
        jdbc
            .sql("select id from job where firm_id = ? and client_id = ? and (data ->> 'billingHold') = 'true' order by id")
            .params(firmId, clientId)
            .query { rs, _ -> rs.getObject("id", UUID::class.java) }
            .list()
}
