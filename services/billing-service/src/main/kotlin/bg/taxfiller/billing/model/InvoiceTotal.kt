package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.util.UUID

/** An issued invoice's total with its currency (insights-service's revenue and aging reports read these over HTTP). */
data class InvoiceTotal(
    val invoiceId: UUID,
    val amount: BigDecimal,
    val currency: String,
)
