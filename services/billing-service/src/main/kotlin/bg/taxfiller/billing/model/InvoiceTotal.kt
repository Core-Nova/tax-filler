package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.util.UUID

/**
 * An issued invoice's total with its currency and what was paid on it so far, in the same currency (insights-service's
 * revenue and aging reports read these over HTTP). [paid] is zero until a payment is recorded.
 */
data class InvoiceTotal(
    val invoiceId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val paid: BigDecimal = NO_PAYMENT,
) {
    companion object {
        /** Nothing paid yet, in the two-decimal money format. */
        val NO_PAYMENT: BigDecimal = BigDecimal("0.00")
    }
}
