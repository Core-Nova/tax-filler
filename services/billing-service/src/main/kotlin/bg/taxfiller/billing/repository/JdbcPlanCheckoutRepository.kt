package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.PlanCheckout
import bg.taxfiller.billing.model.PlanCheckoutStore
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [PlanCheckoutStore] on `plan_checkout` (V11); row-level security on the bound account does the scoping. */
class JdbcPlanCheckoutRepository(
    private val jdbc: JdbcClient,
) : PlanCheckoutStore {
    override fun insert(checkout: PlanCheckout) {
        jdbc
            .sql(
                "insert into plan_checkout (id, holder_id, purchase_id, provider, provider_ref, amount, currency, checkout_url, status, " +
                    "created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                checkout.id,
                checkout.holderId,
                checkout.purchaseId,
                checkout.provider,
                checkout.providerRef,
                checkout.amount,
                checkout.currency,
                checkout.checkoutUrl,
                checkout.status,
                Timestamp.from(checkout.createdAt),
            ).update()
    }

    override fun openFor(
        holderId: UUID,
        purchaseId: UUID,
        since: Instant,
    ): PlanCheckout? =
        jdbc
            .sql(
                "select * from plan_checkout where holder_id = ? and purchase_id = ? and status = 'open' and created_at >= ? " +
                    "order by created_at desc limit 1",
            ).params(holderId, purchaseId, Timestamp.from(since))
            .query { rs, _ -> checkout(rs) }
            .optional()
            .orElse(null)

    override fun forWebhook(id: UUID): PlanCheckout? {
        jdbc
            .sql("select set_config('app.checkout_id', ?, true)")
            .param(id.toString())
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select * from plan_checkout where id = ?")
            .param(id)
            .query { rs, _ -> checkout(rs) }
            .optional()
            .orElse(null)
    }

    override fun forUpdate(
        holderId: UUID,
        id: UUID,
    ): PlanCheckout? =
        jdbc
            .sql("select * from plan_checkout where holder_id = ? and id = ? for update")
            .params(holderId, id)
            .query { rs, _ -> checkout(rs) }
            .optional()
            .orElse(null)

    override fun markPaid(
        holderId: UUID,
        id: UUID,
    ) {
        jdbc.sql("update plan_checkout set status = 'paid' where holder_id = ? and id = ?").params(holderId, id).update()
    }

    private fun checkout(rs: ResultSet): PlanCheckout =
        PlanCheckout(
            id = rs.getObject("id", UUID::class.java),
            holderId = rs.getObject("holder_id", UUID::class.java),
            purchaseId = rs.getObject("purchase_id", UUID::class.java),
            provider = rs.getString("provider"),
            providerRef = rs.getString("provider_ref"),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            checkoutUrl = rs.getString("checkout_url"),
            status = rs.getString("status"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )
}
