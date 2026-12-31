package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.MatchViewer
import bg.taxfiller.billing.model.PayableInvoice
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.util.UUID

/**
 * The firm's invoices and debit notes that take payments (`invoice`: issued, partial, overdue; numbered), with the total
 * less what was credited and paid, for the statement matcher (AF41c). Restricted clients are left out as in the lists.
 */
class JdbcPayableInvoiceReader(
    private val jdbc: JdbcClient,
) : PayableInvoiceReader {
    override fun payable(
        firmId: UUID,
        viewer: MatchViewer,
        limit: Int,
    ): List<PayableInvoice> =
        jdbc
            .sql(
                "select t.id, t.client_id, t.data ->> 'entityId' as entity_id, t.data ->> 'number' as number, " +
                    "t.data -> 'total' ->> 'amount' as total, t.data -> 'paid' ->> 'amount' as paid, t.data ->> 'currency' as currency, " +
                    "t.data -> 'credited' ->> 'amount' as credited " +
                    "from invoice t where t.firm_id = :firm and t.status in ('issued', 'partial', 'overdue') " +
                    "and t.data ->> 'kind' in ('invoice', 'debit_note') and t.data ->> 'number' is not null " +
                    "and t.data -> 'total' ->> 'amount' is not null and t.data ->> 'currency' is not null " +
                    "and (cast(:seeRestricted as boolean) or not exists (select 1 from client_access ca where ca.firm_id = t.firm_id " +
                    "and ca.client_id = t.client_id and ca.restricted and not (cast(:viewer as text) = any(ca.members)))) " +
                    "order by t.created_at, t.id limit :limit",
            ).param("firm", firmId)
            .param("seeRestricted", viewer.seeRestricted)
            .param("viewer", viewer.sub)
            .param("limit", limit)
            .query(::payable)
            .list()

    private fun payable(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): PayableInvoice {
        val total = BigDecimal(rs.getString("total"))
        val paid = rs.getString("paid")?.let(::BigDecimal) ?: BigDecimal.ZERO
        val credited = rs.getString("credited")?.let(::BigDecimal) ?: BigDecimal.ZERO
        return PayableInvoice(
            id = rs.getObject("id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            entityId = rs.getString("entity_id")?.let { runCatching { UUID.fromString(it) }.getOrNull() },
            number = rs.getString("number"),
            open = total - credited - paid,
            currency = rs.getString("currency"),
        )
    }
}
