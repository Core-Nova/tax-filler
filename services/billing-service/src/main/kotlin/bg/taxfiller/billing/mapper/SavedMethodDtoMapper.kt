package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.PaymentAttemptData
import bg.taxfiller.billing.dto.PaymentAttemptList
import bg.taxfiller.billing.dto.SavedMethodData
import bg.taxfiller.billing.dto.SavedMethodList
import bg.taxfiller.billing.dto.SavedMethodSetup
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.MethodListView
import bg.taxfiller.billing.model.MethodSetupView
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.SavedMethod

/** Model → DTO of saved methods and payment attempts (AF40). The provider's token never leaves the service. */
class SavedMethodDtoMapper {
    fun method(method: SavedMethod): SavedMethodData =
        SavedMethodData(
            id = method.id,
            clientId = method.clientId,
            kind = method.kind,
            status = method.status,
            brand = method.brand,
            last4 = method.last4,
            expMonth = method.expMonth,
            expYear = method.expYear,
            mandateReference = method.mandateReference,
            createdAt = method.createdAt,
            activatedAt = method.activatedAt,
        )

    fun list(view: MethodListView): SavedMethodList = SavedMethodList(view.items.map(::method), view.offered)

    fun setup(view: MethodSetupView): SavedMethodSetup = SavedMethodSetup(method(view.method), view.setupUrl)

    fun attempt(attempt: PaymentAttempt): PaymentAttemptData =
        PaymentAttemptData(
            id = attempt.id,
            invoiceId = attempt.invoiceId,
            paymentMethodId = attempt.methodId,
            kind = attempt.kind,
            status = attempt.status,
            amount = MoneyData(InvoiceMath.text(attempt.amount), attempt.currency),
            collectOn = attempt.collectOn,
            failureReason = attempt.failureReason,
            actionUrl = attempt.actionUrl,
            createdAt = attempt.createdAt,
            updatedAt = attempt.updatedAt,
        )

    fun attempts(items: List<PaymentAttempt>): PaymentAttemptList = PaymentAttemptList(items.map(::attempt))
}
