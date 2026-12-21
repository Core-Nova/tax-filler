package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.PlanRefund
import bg.taxfiller.billing.model.RefundOrder
import bg.taxfiller.billing.model.RefundProvider

/**
 * The refund provider while no payment provider takes the platform's own payments (V31): it calls nothing and answers
 * every refund as `owed`, to be paid back by hand and then recorded as paid (`PlanRefundService.markPaid`). A real
 * provider's adapter (OP14) replaces it in `PlanPurchaseConfig`.
 */
class ManualRefundProvider : RefundProvider {
    override fun refund(order: RefundOrder): PlanRefund = PlanRefund(PlanRefund.OWED)
}
