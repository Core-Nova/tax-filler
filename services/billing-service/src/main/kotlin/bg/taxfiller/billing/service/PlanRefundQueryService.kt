package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.StaffPurchasePage
import java.util.UUID

/**
 * What staff read before recording a refund paid by hand (V40, permission `plans.refunds`): one account's purchases,
 * and the refunds of every account still waiting to be paid back. Paged by offset, at most 100 a page.
 *
 * Row-level security stays as it is: one account's purchases are read with that account bound ([FirmTransactions.inFirm],
 * as `PlanRefundService.markPaid` does); the waiting list runs with no account bound and opens only the read-only
 * policy `plan_purchase_refund_queue` (V9), which shows withdrawn purchases with a refund still waiting and nothing else.
 */
class PlanRefundQueryService(
    private val store: PlanPurchaseStore,
    private val transactions: FirmTransactions,
) {
    /** The purchases of [accountId], newest first; an account with none is an empty page. */
    fun ofAccount(
        accountId: UUID,
        cursor: String?,
        limit: Int,
    ): StaffPurchasePage {
        val offset = OffsetCursor.offsetOf(cursor)
        val size = OffsetCursor.checkedLimit(limit)
        val rows = transactions.inFirm(accountId) { store.page(accountId, offset, size + 1) }
        return page(rows, offset, size)
    }

    /** Every account's refunds waiting to be paid back (owed or failed), the oldest withdrawal first. */
    fun waiting(
        cursor: String?,
        limit: Int,
    ): StaffPurchasePage {
        val offset = OffsetCursor.offsetOf(cursor)
        val size = OffsetCursor.checkedLimit(limit)
        val rows = transactions.withoutFirm { store.refundsWaiting(offset, size + 1) }
        return page(rows, offset, size)
    }

    /** One more row than asked was read: when it came, there is a next page. */
    private fun page(
        rows: List<PlanPurchase>,
        offset: Int,
        size: Int,
    ): StaffPurchasePage {
        val next = if (rows.size > size) OffsetCursor.of(offset + size) else null
        return StaffPurchasePage(rows.take(size), next)
    }
}
