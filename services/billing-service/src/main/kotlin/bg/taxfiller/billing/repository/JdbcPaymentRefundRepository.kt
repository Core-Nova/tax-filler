package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentRefund
import bg.taxfiller.billing.model.PaymentRefundStore
import bg.taxfiller.billing.model.RefundSettlement
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** [PaymentRefundStore] on `payment_refund` and `payment` (V11); every query names the firm, row-level security is the second line. */
class JdbcPaymentRefundRepository(
    private val jdbc: JdbcClient,
) : PaymentRefundStore {
    override fun insert(refund: PaymentRefund) {
        jdbc
            .sql(
                """
                insert into payment_refund (id, firm_id, client_id, invoice_id, payment_id, idempotency_key, amount, currency, status,
                    provider, requested_by, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                refund.id,
                refund.firmId,
                refund.clientId,
                refund.invoiceId,
                refund.paymentId,
                refund.idempotencyKey,
                refund.amount,
                refund.currency,
                refund.status,
                refund.provider,
                refund.requestedBy,
                Timestamp.from(refund.createdAt),
            ).update()
    }

    override fun byKey(
        firmId: UUID,
        idempotencyKey: UUID,
    ): PaymentRefund? =
        jdbc
            .sql("select * from payment_refund where firm_id = ? and idempotency_key = ?")
            .params(firmId, idempotencyKey)
            .query { rs, _ -> refund(rs) }
            .optional()
            .orElse(null)

    override fun ofInvoice(
        firmId: UUID,
        invoiceId: UUID,
    ): List<PaymentRefund> =
        jdbc
            .sql("select * from payment_refund where firm_id = ? and invoice_id = ? order by created_at desc, id")
            .params(firmId, invoiceId)
            .query { rs, _ -> refund(rs) }
            .list()

    override fun paymentsOf(
        firmId: UUID,
        invoiceId: UUID,
    ): List<Payment> =
        jdbc
            .sql("select * from payment where firm_id = ? and invoice_id = ? order by created_at, id")
            .params(firmId, invoiceId)
            .query { rs, _ -> payment(rs) }
            .list()

    override fun settle(
        firmId: UUID,
        id: UUID,
        settlement: RefundSettlement,
    ): PaymentRefund {
        jdbc
            .sql(
                "update payment_refund set status = ?, provider_ref = ?, failure_code = ?, settled_at = ? " +
                    "where firm_id = ? and id = ? and status = 'pending'",
            ).params(settlement.status, settlement.providerRef, settlement.failureCode, Timestamp.from(settlement.at), firmId, id)
            .update()
        return jdbc
            .sql("select * from payment_refund where firm_id = ? and id = ?")
            .params(firmId, id)
            .query { rs, _ -> refund(rs) }
            .single()
    }

    private fun refund(rs: ResultSet): PaymentRefund =
        PaymentRefund(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            paymentId = rs.getObject("payment_id", UUID::class.java),
            idempotencyKey = rs.getObject("idempotency_key", UUID::class.java),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            status = rs.getString("status"),
            provider = rs.getString("provider"),
            requestedBy = rs.getString("requested_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            providerRef = rs.getString("provider_ref"),
            failureCode = rs.getString("failure_code"),
            settledAt = rs.getTimestamp("settled_at")?.toInstant(),
        )

    private fun payment(rs: ResultSet): Payment =
        Payment(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            paidOn = rs.getDate("paid_on").toLocalDate(),
            method = rs.getString("method"),
            source = rs.getString("source"),
            reference = rs.getString("reference"),
            recordedBy = rs.getString("recorded_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )
}
