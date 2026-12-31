package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.CoveredReturn
import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.PlanEnding
import bg.taxfiller.billing.model.PlanPayment
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.PlanWithdrawal
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [PlanPurchaseStore] on `plan_purchase` (V7, V8); row-level security on the bound account does the scoping. */
class JdbcPlanPurchaseRepository(
    private val jdbc: JdbcClient,
) : PlanPurchaseStore {
    override fun insert(
        purchase: PlanPurchase,
        idempotencyKey: UUID,
    ) {
        val early = purchase.earlyStart
        jdbc
            .sql(
                """
                insert into plan_purchase (id, holder_id, idempotency_key, plan_key, price, term_days, currency, status, concluded_at,
                    withdrawal_ends_at, service_starts_at, early_start_request_version, early_start_requested_at,
                    acknowledgement_version, acknowledged_at, purchased_by, terms_version, payment_status, payment_provider,
                    plan_type, return_year, return_country)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                purchase.id,
                purchase.holderId,
                idempotencyKey,
                purchase.planKey,
                purchase.price,
                purchase.termDays,
                purchase.currency,
                purchase.status,
                Timestamp.from(purchase.concludedAt),
                Timestamp.from(purchase.withdrawalEndsAt),
                Timestamp.from(purchase.serviceStartsAt),
                early?.requestVersion,
                early?.requestedAt?.let(Timestamp::from),
                early?.acknowledgementVersion,
                early?.acknowledgedAt?.let(Timestamp::from),
                purchase.purchasedBy,
                purchase.termsVersion,
                purchase.payment?.status,
                purchase.payment?.provider,
                purchase.type.code,
                purchase.coveredReturn?.taxYear,
                purchase.coveredReturn?.country,
            ).update()
    }

    override fun byKey(
        holderId: UUID,
        idempotencyKey: UUID,
    ): PlanPurchase? =
        jdbc
            .sql("select * from plan_purchase where holder_id = ? and idempotency_key = ?")
            .params(holderId, idempotencyKey)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun forUpdate(
        holderId: UUID,
        id: UUID,
    ): PlanPurchase? =
        jdbc
            .sql("select * from plan_purchase where holder_id = ? and id = ? for update")
            .params(holderId, id)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun list(
        holderId: UUID,
        limit: Int,
    ): List<PlanPurchase> =
        jdbc
            .sql("select * from plan_purchase where holder_id = ? order by concluded_at desc, id limit ?")
            .params(holderId, limit)
            .query { rs, _ -> row(rs) }
            .list()

    override fun page(
        holderId: UUID,
        offset: Int,
        limit: Int,
    ): List<PlanPurchase> =
        jdbc
            .sql("select * from plan_purchase where holder_id = ? order by concluded_at desc, id limit ? offset ?")
            .params(holderId, limit, offset)
            .query { rs, _ -> row(rs) }
            .list()

    override fun refundsWaiting(
        offset: Int,
        limit: Int,
    ): List<PlanPurchase> {
        jdbc
            .sql("select set_config('app.refund_queue', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql(
                """
                select * from plan_purchase
                where status in ('withdrawn','ended') and refund_amount > 0
                    and (refund_status is null or refund_status in ('owed','failed'))
                order by coalesce(withdrawn_at, ended_at), id limit ? offset ?
                """.trimIndent(),
            ).params(limit, offset)
            .query { rs, _ -> row(rs) }
            .list()
    }

    override fun withdraw(
        id: UUID,
        withdrawal: PlanWithdrawal,
    ) {
        jdbc
            .sql(
                """
                update plan_purchase set status = ?, withdrawal_statement_version = ?, withdrawn_at = ?, withdrawn_by = ?,
                    refund_amount = ?, refund_status = ?, refund_paid_at = ?, refund_reference = ?, refund_settled_by = ?,
                    withdrawal_consumer_name = ?
                where id = ? and status = ?
                """.trimIndent(),
            ).params(
                PlanPurchase.WITHDRAWN,
                withdrawal.statementVersion,
                Timestamp.from(withdrawal.receivedAt),
                withdrawal.by,
                withdrawal.refund,
                withdrawal.refundState?.status,
                withdrawal.refundState?.paidAt?.let(Timestamp::from),
                withdrawal.refundState?.reference,
                withdrawal.refundState?.settledBy,
                withdrawal.consumerName,
                id,
                PlanPurchase.ACTIVE,
            ).update()
    }

    override fun end(
        id: UUID,
        ending: PlanEnding,
    ) {
        jdbc
            .sql(
                """
                update plan_purchase set status = ?, ended_at = ?, ended_by = ?, refund_amount = ?, refund_status = ?,
                    refund_paid_at = ?, refund_reference = ?, refund_settled_by = ?
                where id = ? and status = ?
                """.trimIndent(),
            ).params(
                PlanPurchase.ENDED,
                Timestamp.from(ending.at),
                ending.by,
                ending.refund,
                ending.refundState?.status,
                ending.refundState?.paidAt?.let(Timestamp::from),
                ending.refundState?.reference,
                ending.refundState?.settledBy,
                id,
                PlanPurchase.ACTIVE,
            ).update()
    }

    override fun markPerformed(
        id: UUID,
        at: Instant,
        by: String,
    ) {
        jdbc
            .sql("update plan_purchase set performed_at = ?, performed_by = ? where id = ? and performed_at is null")
            .params(Timestamp.from(at), by, id)
            .update()
    }

    override fun settleRefund(
        id: UUID,
        refund: PlanRefund,
    ) {
        jdbc
            .sql(
                """
                update plan_purchase set refund_status = ?, refund_paid_at = ?, refund_reference = ?, refund_settled_by = ?
                where id = ? and refund_amount > 0
                """.trimIndent(),
            ).params(refund.status, refund.paidAt?.let(Timestamp::from), refund.reference, refund.settledBy, id)
            .update()
    }

    override fun markPaid(
        id: UUID,
        reference: String,
        at: Instant,
    ) {
        jdbc
            .sql("update plan_purchase set payment_status = 'paid', payment_ref = ?, paid_at = ? where id = ? and payment_status = 'due'")
            .params(reference, Timestamp.from(at), id)
            .update()
    }

    override fun refundLatePayment(
        id: UUID,
        amount: BigDecimal,
        refund: PlanRefund,
    ) {
        jdbc
            .sql(
                """
                update plan_purchase set refund_amount = ?, refund_status = ?, refund_paid_at = ?, refund_reference = ?,
                    refund_settled_by = ?
                where id = ? and status in ('withdrawn','ended')
                """.trimIndent(),
            ).params(amount, refund.status, refund.paidAt?.let(Timestamp::from), refund.reference, refund.settledBy, id)
            .update()
    }

    private fun row(rs: ResultSet): PlanPurchase =
        PlanPurchase(
            id = rs.getObject("id", UUID::class.java),
            holderId = rs.getObject("holder_id", UUID::class.java),
            planKey = rs.getString("plan_key"),
            price = rs.getBigDecimal("price"),
            termDays = rs.getLong("term_days"),
            currency = rs.getString("currency"),
            status = rs.getString("status"),
            concludedAt = instant(rs, "concluded_at")!!,
            withdrawalEndsAt = instant(rs, "withdrawal_ends_at")!!,
            serviceStartsAt = instant(rs, "service_starts_at")!!,
            earlyStart = earlyStart(rs),
            purchasedBy = rs.getString("purchased_by"),
            withdrawal = withdrawal(rs),
            termsVersion = rs.getString("terms_version"),
            performedAt = instant(rs, "performed_at"),
            performedBy = rs.getString("performed_by"),
            payment = payment(rs),
            type = rs.getString("plan_type")?.let(PlanType::fromCode) ?: PlanType.TERM,
            coveredReturn = rs.getString("return_country")?.let { CoveredReturn(rs.getInt("return_year"), it) },
            ending = ending(rs),
        )

    private fun ending(rs: ResultSet): PlanEnding? {
        val at = instant(rs, "ended_at") ?: return null
        return PlanEnding(at, rs.getString("ended_by"), rs.getBigDecimal("refund_amount"), refund(rs))
    }

    private fun payment(rs: ResultSet): PlanPayment? {
        val status = rs.getString("payment_status") ?: return null
        return PlanPayment(status, rs.getString("payment_provider"), instant(rs, "paid_at"), rs.getString("payment_ref"))
    }

    private fun earlyStart(rs: ResultSet): EarlyStart? {
        val requestedAt = instant(rs, "early_start_requested_at") ?: return null
        return EarlyStart(
            rs.getString("early_start_request_version"),
            requestedAt,
            rs.getString("acknowledgement_version"),
            instant(rs, "acknowledged_at")!!,
        )
    }

    private fun withdrawal(rs: ResultSet): PlanWithdrawal? {
        val at = instant(rs, "withdrawn_at") ?: return null
        return PlanWithdrawal(
            rs.getString("withdrawal_statement_version"),
            at,
            rs.getString("withdrawn_by"),
            rs.getBigDecimal("refund_amount"),
            refund(rs),
            rs.getString("withdrawal_consumer_name"),
        )
    }

    /** Where the refund stands; a V7 row with a refund and no status (before V8) was recorded and never paid: owed. */
    private fun refund(rs: ResultSet): PlanRefund? {
        val status = rs.getString("refund_status")
        if (status == null) return PlanRefund.LEGACY_OWED.takeIf { rs.getBigDecimal("refund_amount").signum() > 0 }
        return PlanRefund(status, instant(rs, "refund_paid_at"), rs.getString("refund_reference"), rs.getString("refund_settled_by"))
    }

    private fun instant(
        rs: ResultSet,
        column: String,
    ): Instant? = rs.getTimestamp(column)?.toInstant()
}
