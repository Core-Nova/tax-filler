package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.PlanEventRecorder
import bg.taxfiller.billing.model.Actor
import bg.taxfiller.billing.model.PlanErasureStore
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import org.slf4j.LoggerFactory
import java.util.UUID

/** Told when a refund was paid, so an erasure that waited for it can be finished. */
fun interface PaidRefunds {
    fun refundPaid(
        holderId: UUID,
        purchaseId: UUID,
    )
}

/**
 * The paid plans of a deleted account (V42; `user.deleted`, M14). In one transaction:
 *
 * - every running contract is ended as [PlanEndingService] ends it, so what was prepaid and not used is owed, not lost;
 *   nobody is told by e-mail (the address is gone with the account);
 * - a purchase for which no money moved or can still arrive is deleted with its confirmation;
 * - of the others only the plan, amounts, dates, versions and payment references stay (what paying a refund and the books
 *   need `[verify]` ЗСч чл. 12); who acted and the stored confirmation go, and the name of a withdrawal statement too,
 *   unless it is all that says whom to pay an owed refund by hand: then it goes once that is paid.
 *
 * `user.erasure_completed` is sent once, when no refund waits any more. Until then identity-service shows the erasure as
 * not complete here. Repeating the event changes nothing. Not behind `billing.withdrawal`: erasing is not switchable.
 */
class PlanErasureService(
    private val purchases: PlanPurchaseStore,
    private val erasures: PlanErasureStore,
    private val events: PlanEventRecorder,
    private val transactions: FirmTransactions,
    private val ending: PlanEndingService,
) : PaidRefunds {
    fun erase(holderId: UUID) {
        val kept =
            transactions.inFirm(holderId) {
                val now = ending.now()
                erasures.markErased(holderId, now)
                val rows = purchases.list(holderId, Int.MAX_VALUE).mapNotNull { purchases.forUpdate(holderId, it.id) }
                val closed = rows.map { if (it.status == PlanPurchase.ACTIVE) ending.close(it, Actor.SYSTEM_ID, now) else it }
                val (kept, gone) = closed.partition(::moneyMoved)
                gone.forEach { erasures.delete(it.id) }
                kept.forEach { erasures.strip(it.id, keepName = it.refundWaiting && it.payment?.reference == null) }
                confirm(holderId)
                kept
            }
        log.info("user data erased user={} plan purchases kept={} refunds waiting={}", holderId, kept.size, kept.count { it.refundWaiting })
    }

    /** In the transaction that recorded the refund of [purchaseId] paid: finishes the erasure of a deleted account. */
    override fun refundPaid(
        holderId: UUID,
        purchaseId: UUID,
    ) {
        if (!erasures.erased(holderId)) return
        erasures.strip(purchaseId, keepName = false)
        confirm(holderId)
    }

    private fun confirm(holderId: UUID) {
        if (purchases.list(holderId, Int.MAX_VALUE).any { it.refundWaiting }) return
        val now = ending.now()
        if (erasures.markConfirmed(holderId, now)) events.erasureCompleted(holderId, now)
    }

    /** Whether money was paid, is to be paid back, or may still arrive through a checkout opened before. */
    private fun moneyMoved(purchase: PlanPurchase): Boolean =
        purchase.payment?.isPaid == true || purchase.refundState != null || erasures.hasCheckout(purchase.id)

    private companion object {
        val log = LoggerFactory.getLogger(PlanErasureService::class.java)
    }
}
