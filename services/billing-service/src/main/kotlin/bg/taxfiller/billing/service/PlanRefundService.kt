package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.NoRefundOwedException
import bg.taxfiller.billing.model.PlanPurchaseStore
import bg.taxfiller.billing.model.PlanPurchaseView
import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/**
 * Paying back a withdrawal's refund by hand (V31): while the refund provider is the manual one, a refund stays `owed`
 * until someone records that it was paid, with the payment's reference. No route calls this yet: the permission
 * catalogue has no staff permission for a person's plans, so the staff or service route is a later item (README,
 * "Paid plans and withdrawal"). [by] is who recorded it, kept for the audit trail.
 */
class PlanRefundService(
    private val store: PlanPurchaseStore,
    private val transactions: FirmTransactions,
    private val parts: PlanPurchaseRules,
) {
    /**
     * Records that the refund of purchase [id] of account [holderId] was paid now, under [reference]. A refund already
     * paid answers as it is; a purchase without a refund waiting (not withdrawn, or nothing to pay back) is 409
     * `no_refund_owed`; another account's purchase is 404.
     */
    fun markPaid(
        holderId: UUID,
        id: UUID,
        reference: String,
        by: String,
    ): PlanPurchaseView {
        if (!REFERENCE.matches(reference)) throw ValidationFailedException("reference", "invalid")
        return transactions.inFirm(holderId) {
            val purchase = store.forUpdate(holderId, id) ?: throw NotFoundException()
            val withdrawal = purchase.withdrawal ?: throw NoRefundOwedException()
            val state = withdrawal.refundState ?: throw NoRefundOwedException()
            if (state.status == PlanRefund.PAID) return@inFirm parts.view(purchase)
            val paid = PlanRefund(PlanRefund.PAID, parts.now(), reference, by)
            store.settleRefund(purchase.id, paid)
            parts.view(purchase.copy(withdrawal = withdrawal.copy(refundState = paid)))
        }
    }

    private companion object {
        /** A bank or provider payment reference: letters, digits and `.-_`, at most 64 (no spaces, so no free text). */
        val REFERENCE = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
    }
}
