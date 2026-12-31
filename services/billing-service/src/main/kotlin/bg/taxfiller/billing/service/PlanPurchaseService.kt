package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanCatalogue
import bg.taxfiller.billing.model.PlanEndedException
import bg.taxfiller.billing.model.PlanEndsWithTermException
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseRequest
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.PlanWithdrawal
import bg.taxfiller.billing.model.PlanWithdrawnException
import bg.taxfiller.billing.model.PreparedReturn
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.billing.model.WithdrawalMath
import bg.taxfiller.billing.model.WithdrawalPeriodOverException
import bg.taxfiller.billing.model.WithdrawalRightEndedException
import bg.taxfiller.billing.model.WithdrawalStatement
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import java.util.UUID

/**
 * A person's paid plans and the right of withdrawal (V14, V31; ЗЗП чл. 50, 52а, 55, 57 `[verify]`). The account is
 * the token `sub` (authorised on it; the routes declare `account.manage` on the caller's own data); the person who
 * acted (`act.sub`, else `sub`) is kept with each record for the audit trail.
 *
 * A purchase without the express request and the acknowledgement is the law-neutral default: the service does not
 * start before the withdrawal period ends, and a withdrawal within the period refunds the whole price. With both (and
 * only both: one alone is 400) the service starts at once, a withdrawal refunds the price less what was served
 * ([WithdrawalMath]), and the right ends once the service is performed in full: the end of the term for a plan for a term,
 * the named return prepared for a one-return plan (V42). The price, currency, term and texts come from
 * the [PlanCatalogue], never from the caller; the full confirmation is stored with the purchase. A refund above 0 goes to the [RefundProvider]: through the provider the
 * price was paid with (V31), else recorded as owed. While a provider takes plan payments a purchase is `due` until paid
 * ([PlanPaymentService]); a withdrawal before it is paid refunds nothing (nothing was paid).
 */
class PlanPurchaseService(
    private val store: PlanPurchaseStore,
    private val events: PlanEventRecorder,
    private val transactions: FirmTransactions,
    private val parts: PlanPurchaseRules,
    private val orders: PlanRefundOrders,
    private val confirmations: PlanConfirmations,
) {
    /** Buys [request] for [caller]; the same [idempotencyKey] again answers the first purchase. */
    fun purchase(
        caller: PlanCaller,
        request: PlanPurchaseRequest,
        idempotencyKey: UUID,
    ): PlanPurchaseView {
        val offer = parts.offer(request)
        val earlyStart = parts.earlyStart(request)
        val covered = parts.coveredReturn(request, offer)
        return transactions.inFirm(caller.holderId) {
            val existing = store.byKey(caller.holderId, idempotencyKey)
            if (existing != null) return@inFirm parts.view(existing)
            confirmations.requireAccount(caller.holderId)
            val purchase = parts.newPurchase(caller, offer, earlyStart, covered)
            store.insert(purchase, idempotencyKey)
            confirmations.store(purchase, offer)
            events.purchased(purchase, offer, parts.trader)
            parts.view(purchase)
        }
    }

    /** The plans on offer now (V31): the configured catalogue in the currency of this year; empty when none is set. */
    fun offers(): List<PlanOffer> = parts.offered()

    /** Who sells them (V42); null while nothing is configured. */
    fun trader(): TraderDetails? = parts.trader

    /** The offer of plan [key] whose terms are at [version] now (V42); 404 for any other plan or version. */
    fun termsOf(
        key: String,
        version: String,
    ): PlanOffer = parts.offerAt(key, version) ?: throw NotFoundException()

    /** The account's purchases, newest first. */
    fun list(caller: PlanCaller): List<PlanPurchaseView> =
        transactions.inFirm(caller.holderId) { store.list(caller.holderId, LIST_LIMIT).map(parts::view) }

    /** Every purchase of the account, newest first, for "export my data" (V49); only the count is logged. */
    fun export(caller: PlanCaller): List<PlanPurchaseView> {
        val all = transactions.inFirm(caller.holderId) { store.list(caller.holderId, Int.MAX_VALUE).map(parts::view) }
        log.info("data exported user={} plan purchases={}", caller.holderId, all.size)
        return all
    }

    /**
     * The withdrawal [statement] for purchase [id]: the version of its text and the person's name (400 `required` or
     * `invalid`; the receipt repeats it, ЗЗП чл. 52а, ал. 3 and 5). A purchase already withdrawn answers as
     * it is (the first statement stays the record); one of another account is 404; after the period, 409
     * `withdrawal_period_over`; after full performance that ended the right, 409 `withdrawal_right_ended`.
     */
    fun withdraw(
        caller: PlanCaller,
        id: UUID,
        statement: WithdrawalStatement,
    ): PlanPurchaseView {
        parts.requireVersion("statementVersion", statement.version, parts.terms.withdrawal.statementVersions)
        val name = parts.consumerName(statement.consumerName)
        return transactions.inFirm(caller.holderId) {
            val purchase = store.forUpdate(caller.holderId, id) ?: throw NotFoundException()
            if (purchase.status == PlanPurchase.WITHDRAWN) return@inFirm parts.view(purchase)
            if (purchase.status == PlanPurchase.ENDED) throw PlanEndedException()
            val now = parts.now()
            if (!WithdrawalMath.withinPeriod(now, purchase.withdrawalEndsAt)) throw WithdrawalPeriodOverException()
            if (parts.rightEnded(purchase, now)) throw WithdrawalRightEndedException()
            val refund = parts.withdrawalRefund(purchase, now)
            val withdrawal = PlanWithdrawal(statement.version, now, caller.actor, refund, orders.payBack(purchase, refund), name)
            store.withdraw(purchase.id, withdrawal)
            val withdrawn = purchase.copy(status = PlanPurchase.WITHDRAWN, withdrawal = withdrawal)
            events.withdrawn(withdrawn)
            parts.view(withdrawn)
        }
    }

    /**
     * Marks the service of purchase [id] of account [holderId] performed in full now (V31), for the service call that
     * delivers what the plan covers; [by] is the calling client, kept for the audit trail. A second mark answers the
     * first; a withdrawn purchase is 409 `plan_withdrawn`, an ended one 409 `plan_ended`, and a plan for a term (V42) 409
     * `plan_ends_with_term`. With an early start this ends the right of withdrawal.
     */
    fun markPerformed(
        holderId: UUID,
        id: UUID,
        by: String,
    ): PlanPurchaseView =
        transactions.inFirm(holderId) {
            val purchase = store.forUpdate(holderId, id) ?: throw NotFoundException()
            if (purchase.status == PlanPurchase.WITHDRAWN) throw PlanWithdrawnException()
            if (purchase.status == PlanPurchase.ENDED) throw PlanEndedException()
            if (purchase.type == PlanType.TERM) throw PlanEndsWithTermException()
            perform(purchase, by)
        }

    /**
     * V40: filing-service says a return of account [holderId] was prepared ([prepared]); every active purchase of that
     * account that covers it ([PlanPurchaseRules.covers]) is marked performed in full now, as [markPerformed] does. No
     * purchase is the normal case (an empty answer); a withdrawn purchase is never marked; another account's purchases
     * are never read (the account binds row-level security). Marking again answers each first mark.
     */
    fun markCovering(
        holderId: UUID,
        prepared: PreparedReturn,
        by: String,
    ): List<PlanPurchaseView> =
        transactions.inFirm(holderId) {
            store
                .list(holderId, Int.MAX_VALUE)
                .filter { parts.covers(it, prepared) }
                .mapNotNull { store.forUpdate(holderId, it.id) }
                .filter { it.status == PlanPurchase.ACTIVE }
                .map { perform(it, by) }
        }

    /** Marks [purchase] (locked, active) performed now by [by], unless a first mark exists: then that one stands. */
    private fun perform(
        purchase: PlanPurchase,
        by: String,
    ): PlanPurchaseView {
        if (purchase.performedAt != null) return parts.view(purchase)
        val now = parts.now()
        store.markPerformed(purchase.id, now, by)
        return parts.view(purchase.copy(performedAt = now, performedBy = by))
    }

    private companion object {
        val log = LoggerFactory.getLogger(PlanPurchaseService::class.java)
        const val LIST_LIMIT = 100
    }
}
