package bg.taxfiller.notification.model

import java.time.Instant
import java.util.UUID

/**
 * The two confirmations on a durable medium for a paid plan (V14, ЗЗП чл. 50, 52а, 55, 57 `[verify]`): the subject
 * consumed from the BILLING stream and the template it becomes. Both are legally required service messages
 * (category `transactional`, so no preference or unsubscribe switches them off) and are sent without a flag of their
 * own: they exist only when billing-service publishes them, which it does behind `billing.withdrawal`.
 */
enum class PlanMailKind(
    val subject: String,
    val template: String,
) {
    /** One confirmation per purchase: the contract, the right of withdrawal and any early-start request. */
    PURCHASED("billing.plan.purchased.v1", "plan_purchase_confirmed"),

    /** One confirmation per withdrawal statement received. */
    WITHDRAWN("billing.plan.withdrawn.v1", "plan_withdrawal_received"),
    ;

    /** The durable consumer of [subject] on the BILLING stream. */
    val durable: String get() = "notification-" + subject.replace('.', '-').replace('_', '-')
}

/** A plan event as this service needs it: ids, versions and times, for a withdrawal also the statement; never an amount. */
sealed interface PlanMailEvent {
    val kind: PlanMailKind
    val accountId: UUID
    val purchaseId: UUID

    /** One purchase gives one message of each kind, however often (or under which event id) the event arrives. */
    val messageId: String get() = "${kind.template}-$purchaseId"
}

/** The express request to start within the withdrawal period and the acknowledgement of its effect, with their texts' versions and times. */
data class EarlyStartRecord(
    val requestVersion: String,
    val requestedAt: Instant,
    val acknowledgementVersion: String,
    val acknowledgedAt: Instant,
)

/** `billing.plan.purchased.v1`. [withdrawalEndsAt] is exclusive. [earlyStart] is set exactly when the person asked for it. */
data class PlanPurchasedEvent(
    override val accountId: UUID,
    override val purchaseId: UUID,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val serviceStartsAt: Instant,
    val earlyStart: EarlyStartRecord?,
) : PlanMailEvent {
    override val kind: PlanMailKind get() = PlanMailKind.PURCHASED
}

/** What the withdrawal statement said (ЗЗП чл. 52а, ал. 3): whose it is and which contract it ends. */
data class StatementContent(
    val consumerName: String,
    val planKey: String,
    val concludedAt: Instant,
)

/** `billing.plan.withdrawn.v1`. [statement] is null for an event of an older text, which did not carry the name. */
data class PlanWithdrawnEvent(
    override val accountId: UUID,
    override val purchaseId: UUID,
    val statementVersion: String,
    val receivedAt: Instant,
    val refundDue: Boolean,
    val statement: StatementContent? = null,
) : PlanMailEvent {
    override val kind: PlanMailKind get() = PlanMailKind.WITHDRAWN
}

/** What became of one plan event. Codes only. */
enum class PlanMailOutcome {
    /** Handed to the e-mail dispatch (sent, or already handled before: the message log decides). */
    DISPATCHED,

    /** identity-service says the account has no address. */
    NO_ADDRESS,
}
