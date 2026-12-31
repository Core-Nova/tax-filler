package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.NotProviderPaymentException
import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.PaymentRefund
import bg.taxfiller.billing.model.PaymentRefundStore
import bg.taxfiller.billing.model.PaymentSources
import bg.taxfiller.billing.model.ProviderRefundRequest
import bg.taxfiller.billing.model.ProviderRefundResult
import bg.taxfiller.billing.model.ProviderUnavailableException
import bg.taxfiller.billing.model.RefundAsk
import bg.taxfiller.billing.model.RefundSettlement
import bg.taxfiller.billing.model.RefundTooHighException
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IdempotencyKeyReusedException
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.util.UUID

/**
 * Refunds of payments the provider took for a firm's invoices (AX10 leftover), decided before the handler with
 * `invoice.credit` on the invoice (a partner right). Only money the invoice no longer needs goes back: every payment of
 * a credited invoice, else what its payments add up to above its total less its credit notes (a payment that arrived after
 * it was paid, or a note in part to a paid invoice, V50). Per
 * payment at most what it was less its earlier refunds (pending and succeeded ones count, failed ones do not); above
 * either limit is 422 `refund_too_high` with the limit. A manual payment is 422 `not_provider_payment` (paid back by
 * hand). The invoice's `paid` and status never change.
 *
 * The refund is written `pending` in the firm's transaction (the invoice row locked, so two refunds at once queue),
 * then the provider is asked outside it with the refund's `Idempotency-Key`, then the outcome is written with a
 * `system` history line on the invoice (`refund`, or `refund_failed:<code>`). An unreachable provider fails it with
 * `provider_unavailable` and the call answers 503. The same key again answers the first refund (another payment or
 * amount under it is 409 `idempotency_key_reused`). Amounts are decimal; nothing about the payer is stored or logged.
 */
class PaymentRefundService(
    core: RecordCore,
    private val refunds: PaymentRefundStore,
    private val providers: PaymentProviders,
    private val settlement: InvoiceSettlement,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun refund(
        caller: Caller,
        invoiceId: UUID,
        ask: RefundAsk,
        key: UUID,
    ): PaymentRefund {
        val firm = caller.firmId
        val plan = transactions.inFirm(firm) { prepare(caller, invoiceId, ask, key) }
        if (plan.repeat) return plan.refund
        val provider = providers.of(plan.refund.provider) ?: providers.default()
        val request = ProviderRefundRequest(key, plan.paymentRef, plan.refund.amount, plan.refund.currency)
        val result =
            try {
                provider.refund(request)
            } catch (e: ProviderUnavailableException) {
                transactions.inFirm(firm) { settle(caller, plan.refund, null) }
                throw e
            }
        return transactions.inFirm(firm) { settle(caller, plan.refund, result) }
    }

    /** The refunds of invoice [invoiceId], newest first (`invoice.read` decided before the handler). */
    fun list(
        caller: Caller,
        invoiceId: UUID,
    ): List<PaymentRefund> =
        transactions.inFirm(caller.firmId) {
            store.reader.find(InvoiceKind.table, caller.firmId, invoiceId) ?: throw NotFoundException()
            refunds.ofInvoice(caller.firmId, invoiceId)
        }

    private fun prepare(
        caller: Caller,
        invoiceId: UUID,
        ask: RefundAsk,
        key: UUID,
    ): RefundPlan {
        val firm = caller.firmId
        refunds.byKey(firm, key)?.let { earlier ->
            val same = earlier.invoiceId == invoiceId && earlier.paymentId == ask.paymentId && earlier.amount.compareTo(ask.amount) == 0
            if (!same) throw IdempotencyKeyReusedException()
            return RefundPlan(earlier, "", repeat = true)
        }
        val invoice = store.reader.findForUpdate(InvoiceKind.table, firm, invoiceId)?.let(store.rows::toModel) ?: throw NotFoundException()
        check(ask, invoice)
        val payments = refunds.paymentsOf(firm, invoiceId)
        val payment = payments.firstOrNull { it.id == ask.paymentId } ?: throw ValidationFailedException(PAYMENT_ID, "not_found")
        val reference = payment.reference
        if (payment.source != PaymentSources.PROVIDER || reference == null) throw NotProviderPaymentException()
        val limit = refundable(invoice, payments, payment)
        if (ask.amount > limit) throw RefundTooHighException(limit)
        val refund =
            PaymentRefund(
                id = UUID.randomUUID(),
                firmId = firm,
                clientId = payment.clientId,
                invoiceId = invoiceId,
                paymentId = payment.id,
                idempotencyKey = key,
                amount = ask.amount,
                currency = ask.currency,
                status = PaymentRefund.PENDING,
                provider = providers.default().name,
                requestedBy = caller.actorId,
                createdAt = clock.instant(),
            )
        refunds.insert(refund)
        return RefundPlan(refund, reference, repeat = false)
    }

    private fun check(
        ask: RefundAsk,
        invoice: StoredRecord,
    ) {
        if (InvoiceKind.isCreditNote(invoice)) throw NotFoundException()
        if (ask.amount.signum() <= 0) throw ValidationFailedException(AMOUNT, "not_positive")
        if (ask.amount.stripTrailingZeros().scale() > CENTS) throw ValidationFailedException(AMOUNT, "invalid")
        if (ask.currency != settlement.currencyOf(invoice)) throw ValidationFailedException(CURRENCY, "wrong_currency")
    }

    /**
     * How much of [payment] may still go back: at most what it was less its refunds, and at most what the invoice no
     * longer needs (every payment once credited, else what was paid above the total less its credit notes) less all its refunds.
     */
    private fun refundable(
        invoice: StoredRecord,
        payments: List<Payment>,
        payment: Payment,
    ): BigDecimal {
        val active = refunds.ofInvoice(invoice.firmId, invoice.id).filter { it.status != PaymentRefund.FAILED }
        val needed = if (invoice.status == InvoiceKind.CREDITED) BigDecimal.ZERO else owedIn(invoice.data)
        val ofInvoice = payments.sumOf { it.amount } - needed - active.sumOf { it.amount }
        val ofPayment = payment.amount - active.filter { it.paymentId == payment.id }.sumOf { it.amount }
        return ofInvoice.min(ofPayment).max(BigDecimal.ZERO).setScale(CENTS)
    }

    /** Writes the provider's answer ([result]; null: it could not be reached) and the invoice's history line. */
    private fun settle(
        caller: Caller,
        pending: PaymentRefund,
        result: ProviderRefundResult?,
    ): PaymentRefund {
        val now = clock.instant()
        val settled =
            when {
                result == null -> RefundSettlement(PaymentRefund.FAILED, null, PROVIDER_UNAVAILABLE, now)
                result.succeeded -> RefundSettlement(PaymentRefund.SUCCEEDED, result.providerRef, null, now)
                else -> RefundSettlement(PaymentRefund.FAILED, result.providerRef, failureCode(result.failureCode), now)
            }
        val refund = refunds.settle(pending.firmId, pending.id, settled)
        val note = if (settled.status == PaymentRefund.SUCCEEDED) REFUND_NOTE else "$REFUND_FAILED_NOTE:${settled.failureCode}"
        val line = HistoryLine(now, caller.actorId, HistoryKind.SYSTEM, note = note)
        store.activity.add(RecordRef(pending.firmId, InvoiceKind.type, pending.invoiceId), line)
        return refund
    }

    /** The provider's code when it is a plain code, else `other` (nothing the provider sent is stored as free text). */
    private fun failureCode(code: String?): String = code?.takeIf { CODE.matches(it) } ?: OTHER

    /** A refund about to be asked for ([repeat]: an earlier one under the same key, answered as it is). */
    private class RefundPlan(
        val refund: PaymentRefund,
        val paymentRef: String,
        val repeat: Boolean,
    )

    private companion object {
        const val CENTS = 2
        const val PAYMENT_ID = "paymentId"
        const val AMOUNT = "amount.amount"
        const val CURRENCY = "amount.currency"
        const val PROVIDER_UNAVAILABLE = "provider_unavailable"
        const val OTHER = "other"
        const val REFUND_NOTE = "refund"
        const val REFUND_FAILED_NOTE = "refund_failed"
        val CODE = Regex("^[a-z][a-z0-9_]{0,39}$")
    }
}
