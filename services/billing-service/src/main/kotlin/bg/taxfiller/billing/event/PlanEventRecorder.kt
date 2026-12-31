package bg.taxfiller.billing.event

import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.messaging.ErasureCompleted
import bg.taxfiller.messaging.ErasureEvents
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

    /** The contract was ended early, apart from a withdrawal (V42): the confirmation of it by e-mail. */
    const val ENDED = "billing.plan.ended.v1"
}

/** What the plan is in one language, as the buyer was told it (V42); never the price. */
data class PlanEventTexts(
    val name: String,
    val includes: List<String>,
    val vatStatement: String,
    val termStatement: String,
)

/** Who sold the plan (V42): the operator's own public details, no personal data of the buyer. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanEventTrader(
    val name: String,
    val address: String,
    val registrationNumber: String,
    val email: String,
    val phone: String,
    val vatNumber: String?,
)

/**
 * Payload of `billing.plan.purchased.v1`. Ids, codes, versions, times and (V42) what was sold and by whom: never the
 * price, a name or an address of the buyer (notification-service reads the address from identity-service at send time;
 * the price is in the stored confirmation the e-mail names).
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
    val planType: String? = null,
    val taxYear: Int? = null,
    val country: String? = null,
    val texts: Map<String, PlanEventTexts>? = null,
    val trader: PlanEventTrader? = null,
)

/** Payload of `billing.plan.ended.v1` (V42): when the contract ended and whether a refund is due, never its amount. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlanEndedEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val accountId: UUID,
    val actorId: String?,
    val purchaseId: UUID,
    val planKey: String,
    val concludedAt: Instant,
    val endedAt: Instant,
    val refundDue: Boolean,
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
    /** A purchase of [offer] from [trader] (both always given by the service since V42). */
    fun purchased(
        purchase: PlanPurchase,
        offer: PlanOffer? = null,
        trader: TraderDetails? = null,
    )

    fun withdrawn(purchase: PlanPurchase)

    fun ended(purchase: PlanPurchase)

    /** `user.erasure_completed` (M14): this service holds no personal data of the deleted account [userId] any more. */
    fun erasureCompleted(
        userId: UUID,
        at: Instant,
    )
}

class OutboxPlanEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : PlanEventRecorder {
    override fun purchased(
        purchase: PlanPurchase,
        offer: PlanOffer?,
        trader: TraderDetails?,
    ) {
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
                purchase.type.code,
                purchase.coveredReturn?.taxYear,
                purchase.coveredReturn?.country,
                offer?.texts?.mapValues { (_, t) -> PlanEventTexts(t.name, t.includes, t.vatStatement, t.termStatement) },
                trader?.let { PlanEventTrader(it.name, it.address, it.registrationNumber, it.email, it.phone, it.vatNumber) },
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

    override fun ended(purchase: PlanPurchase) {
        val ending = requireNotNull(purchase.ending) { "an ended purchase has its ending" }
        val id = UUID.randomUUID()
        val payload =
            PlanEndedEvent(
                id,
                clock.instant(),
                purchase.holderId,
                ending.by,
                purchase.id,
                purchase.planKey,
                purchase.concludedAt,
                ending.at,
                ending.refund.signum() > 0,
            )
        outbox.add(id, PlanEventSubjects.ENDED, json.writeValueAsString(payload), clock.instant())
    }

    override fun erasureCompleted(
        userId: UUID,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        outbox.add(id, ErasureEvents.ERASURE_COMPLETED, json.writeValueAsString(ErasureCompleted(id, at, userId, SERVICE)), at)
    }

    private companion object {
        /** This service's name in identity-service's `ERASURE_EXPECTED_SERVICES`. */
        const val SERVICE = "billing-service"
    }
}
