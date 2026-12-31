package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.PlanConfirmation
import bg.taxfiller.billing.model.PlanConfirmationStore
import bg.taxfiller.billing.model.PlanErasureStore
import bg.taxfiller.billing.model.PlanLanguages
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The stored confirmations and the erasure of a deleted account's plans (V15), with the account bound for row-level security. */
class JdbcPlanClosingRepository(
    private val jdbc: JdbcClient,
) : PlanConfirmationStore,
    PlanErasureStore {
    override fun insert(confirmation: PlanConfirmation) {
        jdbc
            .sql("insert into plan_confirmation (purchase_id, holder_id, created_at, text_bg, text_en) values (?, ?, ?, ?, ?)")
            .params(
                confirmation.purchaseId,
                confirmation.holderId,
                Timestamp.from(confirmation.createdAt),
                confirmation.texts.getValue(PlanLanguages.BG),
                confirmation.texts.getValue(PlanLanguages.EN),
            ).update()
    }

    override fun find(
        holderId: UUID,
        purchaseId: UUID,
    ): PlanConfirmation? =
        jdbc
            .sql("select * from plan_confirmation where holder_id = ? and purchase_id = ?")
            .params(holderId, purchaseId)
            .query { rs, _ ->
                PlanConfirmation(
                    purchaseId,
                    holderId,
                    rs.getTimestamp("created_at").toInstant(),
                    mapOf(PlanLanguages.BG to rs.getString("text_bg"), PlanLanguages.EN to rs.getString("text_en")),
                )
            }.optional()
            .orElse(null)

    override fun erased(holderId: UUID): Boolean =
        jdbc
            .sql("select count(*) from plan_holder_erasure where holder_id = ?")
            .param(holderId)
            .query(Int::class.java)
            .single() > 0

    override fun markErased(
        holderId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("insert into plan_holder_erasure (holder_id, erased_at) values (?, ?) on conflict (holder_id) do nothing")
            .params(holderId, Timestamp.from(at))
            .update()
    }

    override fun markConfirmed(
        holderId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update plan_holder_erasure set confirmed_at = ? where holder_id = ? and confirmed_at is null")
            .params(Timestamp.from(at), holderId)
            .update() == 1

    override fun hasCheckout(id: UUID): Boolean =
        jdbc
            .sql("select count(*) from plan_checkout where purchase_id = ?")
            .param(id)
            .query(Int::class.java)
            .single() > 0

    override fun delete(id: UUID) {
        jdbc.sql("delete from plan_confirmation where purchase_id = ?").param(id).update()
        jdbc.sql("delete from plan_purchase where id = ?").param(id).update()
    }

    override fun strip(
        id: UUID,
        keepName: Boolean,
    ) {
        jdbc.sql("delete from plan_confirmation where purchase_id = ?").param(id).update()
        jdbc
            .sql(
                """
                update plan_purchase set purchased_by = '$ERASED',
                    withdrawn_by = case when withdrawn_by is null then null else '$ERASED' end,
                    ended_by = case when ended_by is null then null else '$ERASED' end,
                    withdrawal_consumer_name = case when ? then withdrawal_consumer_name end
                where id = ?
                """.trimIndent(),
            ).params(keepName, id)
            .update()
    }

    private companion object {
        /** Stands where a person's id was. */
        const val ERASED = "erased"
    }
}
