package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.AnnualReturnPaymentItem
import bg.taxfiller.engine.dto.PaymentDiscountItem
import bg.taxfiller.engine.dto.PaymentResponse
import bg.taxfiller.engine.model.FeatureFlags
import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.PaymentDiscount
import bg.taxfiller.engine.rules.PaymentPack
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.PackParameter
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * How the tax of a year's return is paid (AF60), from the pack's `payment.yaml`: the due date from `deadlines.yaml`,
 * the discount's numbers from `parameters.yaml` through the country adapter. Rule pack data only: stores and reads no
 * user data, and computes no amount to pay (that is the case's computation). Behind flag `portal.return_summary` for the
 * caller (AF60): 404 `not_found` while off, before the pack is looked at.
 */
@Service
class PaymentService(
    private val packs: RulePacks,
    private val adapters: Adapters,
    private val flags: FeatureFlags,
) {
    /** [subject] is the caller's `sub`, the flag's targeting key. */
    fun payment(
        key: JurisdictionKey,
        subject: String?,
    ): PaymentResponse {
        if (!flags.enabled(FeatureFlags.RETURN_SUMMARY, subject)) {
            throw ProblemException(HttpStatus.NOT_FOUND, "not_found", "Not found")
        }
        val payment = packs.payment(key)
        val a = payment.annualReturn
        val header = packs.header(key)
        return PaymentResponse(
            taxYear = key.taxYear,
            currency = header.currency.currencyCode,
            packVersion = header.version,
            annualReturn =
                AnnualReturnPaymentItem(
                    payee = a.payee,
                    iban = a.iban,
                    paymentCode = a.paymentCode,
                    due = payment.dueDate(packs.deadlines(key)),
                    discount = a.discount?.let { discountOf(key, payment, it) },
                    refundText = a.refund.text,
                    verify = a.verify,
                ),
        )
    }

    private fun discountOf(
        key: JurisdictionKey,
        payment: PaymentPack,
        discount: PaymentDiscount,
    ): PaymentDiscountItem {
        val rate = parameter(key, discount.rate)
        val cap = discount.cap?.let { parameter(key, it) }
        return PaymentDiscountItem(
            rate = requireNotNull(rate.value).stripTrailingZeros().toPlainString(),
            cap = cap?.value,
            until = requireNotNull(payment.discountUntil(key.taxYear)),
            condition = discount.condition,
            verify = payment.annualReturn.verify || rate.provisional || cap?.provisional == true,
        )
    }

    /** A parameter the start-up check found (Adapters); missing here is a deployment error, not a 404. */
    private fun parameter(
        key: JurisdictionKey,
        name: String,
    ): PackParameter {
        val served = adapters.calculator(key)
        return checkNotNull(served.calculator.parameter(served.pack, name, null)) { "payment.yaml of $key: no parameter $name" }
    }
}
