package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.MoneySerializer
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal
import java.time.LocalDate

/**
 * The discount on the tax to pay (AF60): [rate] in percent (a decimal string), at most [cap] in the pack currency (null:
 * no cap), when paid by [until]; [condition] says what earns it. [verify] true: a number or the date is not checked.
 */
data class PaymentDiscountItem(
    val rate: String,
    @get:JsonSerialize(using = MoneySerializer::class) val cap: BigDecimal?,
    val until: LocalDate,
    val condition: LocalText,
    val verify: Boolean,
)

/**
 * How the tax of the annual return is paid (AF60): payee, account and payment code, the due date (the statutory
 * filing deadline, not moved off weekends), an optional discount and what the refund looks like.
 */
data class AnnualReturnPaymentItem(
    val payee: LocalText,
    val iban: String,
    val paymentCode: String,
    val due: LocalDate,
    val discount: PaymentDiscountItem?,
    val refundText: LocalText,
    val verify: Boolean,
)

/** Answer of `GET /v1/{country}/{year}/payment`: the `payment.yaml` of the year's rule pack, dates resolved. */
data class PaymentResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val annualReturn: AnnualReturnPaymentItem,
)
