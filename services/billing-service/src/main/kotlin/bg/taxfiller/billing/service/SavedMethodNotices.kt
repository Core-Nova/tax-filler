package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.AttemptKinds
import bg.taxfiller.billing.model.AttemptStatus
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ChargeNotice
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.MethodKinds
import bg.taxfiller.billing.model.MethodStatus
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.PaymentMethods
import bg.taxfiller.billing.model.PaymentProvider
import bg.taxfiller.billing.model.PaymentSources
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.SavedMethod
import bg.taxfiller.billing.model.SetupNotice
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.AttemptChange
import bg.taxfiller.billing.repository.AttemptStore
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.billing.repository.ProviderEvents
import bg.taxfiller.billing.repository.SavedMethodStore
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the setup and charge notices work with besides the record core. */
data class NoticeParts(
    val methods: SavedMethodStore,
    val attempts: AttemptStore,
    val seen: ProviderEvents,
    val settlement: InvoiceSettlement,
    val directory: PortalDirectory,
    val events: BillingEventRecorder,
    val flags: FeatureFlags,
)

/**
 * The payment provider's notices about saved methods and their payments (AF40), after [PaymentWebhookService] checked
 * size, provider and signature. The method or attempt named is found with no firm bound (404 when unknown, of another
 * provider, or when its firm has `firm.billing` off; a setup also needs its kind's flag), then in that firm's
 * transaction an event id seen before changes nothing.
 *
 * - `setup.succeeded`: a pending method becomes active with the provider's token and hints (a mandate needs its
 *   reference, else 400); the client group's older active method of that kind is removed and its scheduled
 *   collections cancelled. `setup.failed`: the pending method is removed.
 * - `charge.succeeded`: a pending attempt records the payment (`provider`, `card` or `direct_debit`, the provider's
 *   reference) and settles the invoice as a checkout does. `charge.failed`: the attempt fails with the reason code; the
 *   invoice stays unpaid (issued, partial or overdue: "back to open"), its history gets a `system` line
 *   `payment_failed:<reason>` and the client group's portal contacts are notified (`billing.invoice.payment_failed`,
 *   ids only). A revoked mandate is removed.
 */
class SavedMethodNotices(
    core: RecordCore,
    private val parts: NoticeParts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun setup(
        provider: PaymentProvider,
        notice: SetupNotice,
    ): List<String> {
        val found = transactions.withoutFirm { parts.methods.forWebhook(notice.setupId) } ?: throw NotFoundException()
        if (found.provider != provider.name || !enabled(found.firmId, MethodKinds.flagOf(found.kind))) throw NotFoundException()
        return transactions.inFirm(found.firmId) { takeSetup(provider, found, notice) }
    }

    fun charge(
        provider: PaymentProvider,
        notice: ChargeNotice,
    ) {
        val found = transactions.withoutFirm { parts.attempts.attemptForWebhook(notice.chargeId) } ?: throw NotFoundException()
        if (found.provider != provider.name || !enabled(found.firmId, null)) throw NotFoundException()
        transactions.inFirm(found.firmId) { takeCharge(provider, found, notice) }
    }

    /** Returns the provider tokens of methods replaced by the new one, for the provider to forget after the transaction. */
    private fun takeSetup(
        provider: PaymentProvider,
        found: SavedMethod,
        notice: SetupNotice,
    ): List<String> {
        val firm = found.firmId
        if (!parts.seen.firstTime(firm, provider.name, notice.eventId, clock.instant())) return emptyList()
        val method = parts.methods.findForUpdate(firm, found.id) ?: throw NotFoundException()
        if (method.status != MethodStatus.PENDING) return emptyList()
        val now = clock.instant()
        return when (notice.type) {
            ProviderNotice.SETUP_SUCCEEDED -> {
                val details = notice.details ?: throw ValidationFailedException(METHOD, "required")
                if (method.kind == MethodKinds.DIRECT_DEBIT && details.mandateReference == null) {
                    throw ValidationFailedException(MANDATE, "required")
                }
                val older = parts.methods.active(firm, method.clientId, method.kind)
                older?.let { retire(it, now) }
                parts.methods.activate(firm, method.id, details, now)
                listOfNotNull(older?.providerToken)
            }
            ProviderNotice.SETUP_FAILED -> {
                parts.methods.remove(firm, method.id, Caller.system(firm).actorId, now)
                emptyList()
            }
            else -> emptyList()
        }
    }

    private fun takeCharge(
        provider: PaymentProvider,
        found: PaymentAttempt,
        notice: ChargeNotice,
    ) {
        val firm = found.firmId
        if (!parts.seen.firstTime(firm, provider.name, notice.eventId, clock.instant())) return
        val attempt = parts.attempts.attemptForUpdate(firm, found.id) ?: throw NotFoundException()
        if (attempt.status != AttemptStatus.PENDING) return
        when (notice.type) {
            ProviderNotice.CHARGE_SUCCEEDED -> succeeded(attempt, notice)
            ProviderNotice.CHARGE_FAILED -> failed(attempt, FailureReasons.of(notice.failureCode))
            else -> Unit
        }
    }

    private fun succeeded(
        attempt: PaymentAttempt,
        notice: ChargeNotice,
    ) {
        val firm = attempt.firmId
        val invoice =
            store.reader.findForUpdate(InvoiceKind.table, firm, attempt.invoiceId)?.let(store.rows::toModel) ?: throw NotFoundException()
        val method = if (attempt.kind == AttemptKinds.COLLECTION) PaymentMethods.DIRECT_DEBIT else PaymentMethods.CARD
        val entry = PaymentEntry(attempt.amount, attempt.currency, LocalDate.ofInstant(notice.at, SOFIA), method, null)
        parts.settlement.record(Caller.system(firm), invoice, entry, PaymentOrigin(PaymentSources.PROVIDER, attempt.providerRef))
        parts.attempts.move(firm, attempt.id, AttemptChange(AttemptStatus.SUCCEEDED, clock.instant()))
    }

    private fun failed(
        attempt: PaymentAttempt,
        reason: String,
    ) {
        val firm = attempt.firmId
        val now = clock.instant()
        parts.attempts.move(firm, attempt.id, AttemptChange(AttemptStatus.FAILED, now, reason))
        if (reason == FailureReasons.MANDATE_REVOKED) parts.methods.find(firm, attempt.methodId)?.let { retire(it, now) }
        val invoice = store.reader.find(InvoiceKind.table, firm, attempt.invoiceId)?.let(store.rows::toModel) ?: return
        val line = HistoryLine(now, Caller.system(firm).actorId, HistoryKind.SYSTEM, note = "$FAILED_NOTE:$reason")
        store.activity.add(RecordRef(firm, InvoiceKind.type, invoice.id), line)
        val contacts = parts.directory.contacts(firm, attempt.clientId, PaymentService.entityOf(invoice))
        if (contacts.isEmpty()) return
        val refs = mapOf(PaymentService.INVOICE_ID to invoice.id.toString(), PaymentService.CLIENT_ID to attempt.clientId.toString())
        parts.events.notifyRequested(null, NotifyCommand(firm, PAYMENT_FAILED_EVENT, contacts, refs))
    }

    /** An active method is no longer used: removed by the system, its scheduled collections cancelled. */
    private fun retire(
        method: SavedMethod,
        now: Instant,
    ) {
        parts.methods.remove(method.firmId, method.id, Caller.system(method.firmId).actorId, now)
        parts.attempts.cancelScheduled(method.firmId, method.id, FailureReasons.METHOD_REMOVED, now)
    }

    private fun enabled(
        firm: UUID,
        flag: String?,
    ): Boolean {
        val key = firm.toString()
        if (!parts.flags.enabled(FeatureFlags.BILLING, key, emptySet())) return false
        return flag == null || parts.flags.enabled(flag, key, emptySet())
    }

    companion object {
        /** The notification key of a failed payment with a saved method, to the client group's portal contacts. */
        const val PAYMENT_FAILED_EVENT = "billing.invoice.payment_failed"
        private const val FAILED_NOTE = "payment_failed"
        private const val METHOD = "method"
        private const val MANDATE = "method.mandateReference"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
