package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanWithdrawal
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [PlanPurchaseStore] on `plan_purchase` (V7); row-level security on the bound account does the scoping. */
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
                    acknowledgement_version, acknowledged_at, purchased_by)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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

    override fun withdraw(
        id: UUID,
        withdrawal: PlanWithdrawal,
    ) {
        jdbc
            .sql(
                """
                update plan_purchase set status = ?, withdrawal_statement_version = ?, withdrawn_at = ?, withdrawn_by = ?,
                    refund_amount = ?
                where id = ? and status = ?
                """.trimIndent(),
            ).params(
                PlanPurchase.WITHDRAWN,
                withdrawal.statementVersion,
                Timestamp.from(withdrawal.receivedAt),
                withdrawal.by,
                withdrawal.refund,
                id,
                PlanPurchase.ACTIVE,
            ).update()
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
        )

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
        )
    }

    private fun instant(
        rs: ResultSet,
        column: String,
    ): Instant? = rs.getTimestamp(column)?.toInstant()
}
