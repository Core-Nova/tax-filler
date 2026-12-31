package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.util.UUID

/**
 * An issued invoice's total after its credit notes, with its currency and what was paid and [credited] on it so far, in
 * the same currency (insights-service's revenue and aging reports read these over HTTP, so a note in part lowers both).
 * [paid] and [credited] are zero until a payment is recorded or a credit note issued.
 */
data class InvoiceTotal(
    val invoiceId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val paid: BigDecimal = NO_PAYMENT,
    val credited: BigDecimal = NO_PAYMENT,
) {
    companion object {
        /** Nothing paid yet, in the two-decimal money format. */
        val NO_PAYMENT: BigDecimal = BigDecimal("0.00")
    }
}
