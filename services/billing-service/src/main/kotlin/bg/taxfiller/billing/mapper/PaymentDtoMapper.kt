package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.BillingSettingsData
import bg.taxfiller.billing.dto.CheckoutLink
import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.PartyData
import bg.taxfiller.billing.dto.PaymentData
import bg.taxfiller.billing.dto.PaymentInput
import bg.taxfiller.billing.dto.PaymentPage
import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.CheckoutLinkView
import bg.taxfiller.billing.model.FirmDetails
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.PaymentPageView
import bg.taxfiller.billing.model.SettingsChange
import java.math.BigDecimal

/** Model ↔ DTO of payments, checkouts and the firm's settings. Amounts as two-place decimal strings. */
class PaymentDtoMapper {
    /** A validated `PaymentInput` (bean validation has checked that every required field is there). */
    fun entry(input: PaymentInput): PaymentEntry {
        val amount = input.amount!!
        return PaymentEntry(
            BigDecimal(amount.amount),
            amount.currency!!,
            input.paidOn!!,
            input.method!!,
            input.reference?.trim()?.ifEmpty { null },
        )
    }

    fun payment(payment: Payment): PaymentData =
        PaymentData(
            id = payment.id,
            invoiceId = payment.invoiceId,
            clientId = payment.clientId,
            amount = money(payment.amount, payment.currency),
            paidOn = payment.paidOn,
            method = payment.method,
            source = payment.source,
            reference = payment.reference,
            recordedBy = payment.recordedBy,
            createdAt = payment.createdAt,
        )

    fun page(page: PaymentPageView): PaymentPage = PaymentPage(page.items.map(::payment), page.nextCursor)

    fun checkout(link: CheckoutLinkView): CheckoutLink = CheckoutLink(money(link.amount, link.currency), link.checkoutUrl)

    fun settings(settings: BillingSettings): BillingSettingsData =
        BillingSettingsData(
            settings.paymentTermDays,
            settings.pauseOnOverdue,
            settings.overdueDays,
            settings.firstInvoiceNumber,
            settings.seriesStarted,
            settings.debitNoticeDays,
            with(settings.issuer) { PartyData(name, address, identificationNumber, vatNumber) },
            settings.vatRegistered,
            settings.noVatReason,
        )

    fun change(data: BillingSettingsData): SettingsChange =
        SettingsChange(
            data.paymentTermDays,
            data.pauseOnOverdue,
            data.overdueDays,
            data.firstInvoiceNumber,
            data.debitNoticeDays,
            data.issuer?.let { FirmDetails(stated(it.name), stated(it.address), stated(it.identificationNumber), stated(it.vatNumber)) },
            data.vatRegistered,
            data.noVatReason?.trim(),
        )

    private fun stated(text: String?): String? = text?.trim()?.ifEmpty { null }

    private fun money(
        amount: BigDecimal,
        currency: String,
    ): MoneyData = MoneyData(InvoiceMath.text(amount), currency)
}
