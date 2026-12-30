package bg.taxfiller.billing.event

import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** Subjects of the paid plan events (V14); stream BILLING (`billing.>`). */
object PlanEventSubjects {
    /** A plan was bought: the durable-medium confirmation of the contract, and of the early start when asked for. */
    const val PURCHASED = "billing.plan.purchased.v1"

    /** A withdrawal statement was received: the durable-medium confirmation of its receipt. */
    const val WITHDRAWN = "billing.plan.withdrawn.v1"
}

/**
 * Payload of `billing.plan.purchased.v1`. Ids, codes, versions and times only: never the price, a name or an address
 * (notification-service reads the address from identity-service at send time).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanPurchasedEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val accountId: UUID,
    val actorId: String?,
    val purchaseId: UUID,
    val planKey: String,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val serviceStartsAt: Instant,
    val earlyStart: Boolean,
    val earlyStartRequestVersion: String? = null,
    val earlyStartRequestedAt: Instant? = null,
    val acknowledgementVersion: String? = null,
    val acknowledgedAt: Instant? = null,
)

/**
 * Payload of `billing.plan.withdrawn.v1`: the statement and whether a refund is due, never its amount. [consumerName] is
 * the only name in a plan event: the law wants the receipt to repeat the statement (ЗЗП чл. 52а, ал. 5), and
 * notification-service builds it from this event alone. [concludedAt] is when the contract was made.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanWithdrawnEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val accountId: UUID,
    val actorId: String?,
    val purchaseId: UUID,
    val planKey: String,
    val statementVersion: String,
    val receivedAt: Instant,
    val refundDue: Boolean,
    val concludedAt: Instant,
    val consumerName: String? = null,
)

/** Records the paid plan events in the caller's transaction through the outbox (the relay publishes them). */
interface PlanEventRecorder {
    fun purchased(purchase: PlanPurchase)

    fun withdrawn(purchase: PlanPurchase)
}

class OutboxPlanEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : PlanEventRecorder {
    override fun purchased(purchase: PlanPurchase) {
        val id = UUID.randomUUID()
        val early = purchase.earlyStart
        val payload =
            PlanPurchasedEvent(
                id,
                clock.instant(),
                purchase.holderId,
                purchase.purchasedBy,
                purchase.id,
                purchase.planKey,
                purchase.concludedAt,
                purchase.withdrawalEndsAt,
                purchase.serviceStartsAt,
                early != null,
                early?.requestVersion,
                early?.requestedAt,
                early?.acknowledgementVersion,
                early?.acknowledgedAt,
            )
        outbox.add(id, PlanEventSubjects.PURCHASED, json.writeValueAsString(payload), clock.instant())
    }

    override fun withdrawn(purchase: PlanPurchase) {
        val withdrawal = requireNotNull(purchase.withdrawal) { "a withdrawn purchase has its statement" }
        val id = UUID.randomUUID()
        val payload =
            PlanWithdrawnEvent(
                id,
                clock.instant(),
                purchase.holderId,
                withdrawal.by,
                purchase.id,
                purchase.planKey,
                withdrawal.statementVersion,
                withdrawal.receivedAt,
                withdrawal.refund.signum() > 0,
                purchase.concludedAt,
                withdrawal.consumerName,
            )
        outbox.add(id, PlanEventSubjects.WITHDRAWN, json.writeValueAsString(payload), clock.instant())
    }
}
