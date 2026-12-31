package bg.taxfiller.billing.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.LocalDate
import java.util.UUID

/** Money that is still moving, and the newest invoice (V48). Read in the firm's transaction. */
interface OpenMoneyReader {
    fun hasPendingRefund(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean

    /** A charge or a collection that was started and has no outcome yet. */
    fun hasPendingPayment(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean

    /** The issue date of the client group's newest invoice; null without an issued one. */
    fun newestInvoice(
        firmId: UUID,
        clientId: UUID,
    ): LocalDate?
}

class JdbcOpenMoneyReader(
    private val jdbc: JdbcClient,
) : OpenMoneyReader {
    override fun hasPendingRefund(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean = exists("payment_refund where status = 'pending'", firmId, clientId)

    override fun hasPendingPayment(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean = exists("payment_attempt where status in ('scheduled', 'pending')", firmId, clientId)

    override fun newestInvoice(
        firmId: UUID,
        clientId: UUID,
    ): LocalDate? =
        jdbc
            .sql(
                "select coalesce(max(coalesce(data ->> 'issueDate', left(updated_at::text, 10))), '') from invoice " +
                    "where firm_id = ? and client_id = ? and status <> 'draft'",
            ).params(firmId, clientId)
            .query(String::class.java)
            .single()
            .takeIf { it.isNotEmpty() }
            ?.let(LocalDate::parse)

    private fun exists(
        rows: String,
        firmId: UUID,
        clientId: UUID?,
    ): Boolean {
        val ofClient = if (clientId == null) "" else " and client_id = ?"
        return jdbc
            .sql("select exists (select 1 from $rows and firm_id = ?$ofClient)")
            .params(listOfNotNull(firmId, clientId))
            .query(Boolean::class.java)
            .single()
    }
}
