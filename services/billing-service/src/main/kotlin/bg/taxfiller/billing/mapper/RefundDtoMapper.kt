package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.PaymentRefundData
import bg.taxfiller.billing.dto.PaymentRefundInput
import bg.taxfiller.billing.dto.PaymentRefundList
import bg.taxfiller.billing.model.PaymentRefund
import bg.taxfiller.billing.model.RefundAsk
import java.math.BigDecimal

/** Refunds of provider payments (AX10 leftover) between the contract's shapes and the service's models. */
class RefundDtoMapper {
    fun ask(input: PaymentRefundInput): RefundAsk {
        val amount = input.amount!!
        return RefundAsk(input.paymentId!!, BigDecimal(amount.amount), amount.currency!!)
    }

    fun refund(refund: PaymentRefund): PaymentRefundData =
        PaymentRefundData(
            id = refund.id,
            invoiceId = refund.invoiceId,
            paymentId = refund.paymentId,
            amount = MoneyData(refund.amount.setScale(2).toPlainString(), refund.currency),
            status = refund.status,
            failureCode = refund.failureCode,
            providerRef = refund.providerRef,
            requestedBy = refund.requestedBy,
            createdAt = refund.createdAt,
            settledAt = refund.settledAt,
        )

    fun list(refunds: List<PaymentRefund>): PaymentRefundList = PaymentRefundList(refunds.map(::refund))
}
