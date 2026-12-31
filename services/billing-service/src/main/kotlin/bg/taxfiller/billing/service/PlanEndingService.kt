package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanClosing
import bg.taxfiller.billing.model.PlanEnding
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.PlanWithdrawnException
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/** Asks the [RefundProvider] to pay back what a closed purchase refunds, through the provider it was paid with, if any. */
class PlanRefundOrders(
    private val refunds: RefundProvider,
) {
    /** Where paying [amount] of [purchase] back stands; null when it is 0 (nothing to pay). */
    fun payBack(
        purchase: PlanPurchase,
        amount: BigDecimal,
    ): PlanRefund? {
        if (amount.signum() <= 0) return null
        val paid = purchase.payment?.takeIf { it.isPaid }
        return refunds.refund(RefundOrder(purchase.id, purchase.holderId, amount, purchase.currency, paid?.provider, paid?.reference))
    }
}

/**
 * Ending a paid plan's contract without deleting the account (V42; terms of service 1.5, 9.1, 12.2 `[verify]`). It needs
 * no reason and no withdrawal period. The refund is [PlanPurchaseRules.endingRefund]; it is paid back as a withdrawal's
 * is and confirmed by e-mail from `billing.plan.ended.v1`. The row is locked, so ending twice (or at once) records one
 * ending, one refund and one event. What a person sees before deleting their account ([closings]) comes from here too.
 */
class PlanEndingService(
    private val store: PlanPurchaseStore,
    private val events: PlanEventRecorder,
    private val transactions: FirmTransactions,
    private val rules: PlanPurchaseRules,
    private val orders: PlanRefundOrders,
) {
    /**
     * Ends the contract of purchase [id] now. One ended before answers as it is; a withdrawn one is 409 `plan_withdrawn`;
     * one of another account is 404. After full performance the refund is 0.
     */
    fun end(
        caller: PlanCaller,
        id: UUID,
    ): PlanPurchaseView =
        transactions.inFirm(caller.holderId) {
            val purchase = store.forUpdate(caller.holderId, id) ?: throw NotFoundException()
            when (purchase.status) {
                PlanPurchase.ENDED -> rules.view(purchase)
                PlanPurchase.WITHDRAWN -> throw PlanWithdrawnException()
                else -> {
                    val ended = close(purchase, caller.actor, rules.now())
                    events.ended(ended)
                    rules.view(ended)
                }
            }
        }

    fun now(): Instant = rules.now()

    /** Ends [purchase] (locked, active) at [at] and asks for its refund, in the caller's transaction; tells nobody. */
    fun close(
        purchase: PlanPurchase,
        by: String,
        at: Instant,
    ): PlanPurchase {
        val refund = rules.endingRefund(purchase, at)
        val ending = PlanEnding(at, by, refund, orders.payBack(purchase, refund))
        store.end(purchase.id, ending)
        return purchase.copy(status = PlanPurchase.ENDED, ending = ending)
    }

    /** The purchases of [caller] that matter before the account is deleted: still running, or with a refund to be paid. */
    fun closings(caller: PlanCaller): List<PlanClosing> =
        transactions.inFirm(caller.holderId) {
            val now = rules.now()
            store
                .list(caller.holderId, Int.MAX_VALUE)
                .map { closing(it, now) }
                .filter { it.canWithdraw || it.canEnd || it.refundWaiting }
        }

    private fun closing(
        purchase: PlanPurchase,
        now: Instant,
    ): PlanClosing {
        val view = rules.view(purchase)
        return PlanClosing(
            purchase,
            view.canWithdraw,
            view.canEnd,
            rules.withdrawalRefund(purchase, now).takeIf { view.canWithdraw },
            rules.endingRefund(purchase, now).takeIf { view.canEnd },
            purchase.refundWaiting,
        )
    }
}
