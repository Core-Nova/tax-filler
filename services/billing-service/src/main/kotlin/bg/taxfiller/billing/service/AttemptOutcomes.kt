package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.model.AttemptKinds
import bg.taxfiller.billing.model.AttemptStatus
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ChargeResult
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.PaymentAttempt
import bg.taxfiller.billing.model.SavedMethod
import bg.taxfiller.billing.repository.AttemptChange
import bg.taxfiller.billing.repository.AttemptStore
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.billing.repository.SavedMethodStore
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.Instant

/**
 * A payment with a saved method that did not go through, however the provider said so: a `charge.failed` notice
 * (AF40), a charge declined at once or a customer step not finished (OP14). The attempt fails with the reason code; the
 * invoice keeps its status (issued, partial or overdue: "back to open"), its history gets a `system` line
 * `payment_failed:<reason>` and the client group's portal contacts are asked to be told
 * (`billing.invoice.payment_failed`, ids only, never an amount). A revoked mandate is retired. Runs inside the firm's
 * transaction.
 */
class AttemptOutcomes(
    core: RecordCore,
    private val methods: SavedMethodStore,
    private val attempts: AttemptStore,
    private val directory: PortalDirectory,
    private val events: BillingEventRecorder,
) {
    private val store = core.store
    private val clock = core.clock

    fun fail(
        attempt: PaymentAttempt,
        reason: String,
    ) {
        val firm = attempt.firmId
        val now = clock.instant()
        attempts.move(firm, attempt.id, AttemptChange(AttemptStatus.FAILED, now, reason))
        if (reason == FailureReasons.MANDATE_REVOKED) methods.find(firm, attempt.methodId)?.let { retire(it, now) }
        val invoice = store.reader.find(InvoiceKind.table, firm, attempt.invoiceId)?.let(store.rows::toModel) ?: return
        val line = HistoryLine(now, Caller.system(firm).actorId, HistoryKind.SYSTEM, note = "$FAILED_NOTE:$reason")
        store.activity.add(RecordRef(firm, InvoiceKind.type, invoice.id), line)
        val contacts = directory.contacts(firm, attempt.clientId, PaymentService.entityOf(invoice))
        if (contacts.isEmpty()) return
        val refs = mapOf(PaymentService.INVOICE_ID to invoice.id.toString(), PaymentService.CLIENT_ID to attempt.clientId.toString())
        events.notifyRequested(null, NotifyCommand(firm, PAYMENT_FAILED_EVENT, contacts, refs, RecipientAudience.CONTACT))
    }

    /**
     * The provider's first answer to [attempt]'s charge (OP14), in the firm's transaction: pending waits for the
     * webhook; declined fails the attempt at once with the provider's code ([fail]); action required waits for the
     * customer's step on the provider's page, except for a direct-debit collection, which nobody is there to finish
     * (`authentication_failed`). Returns the attempt as it now stands.
     */
    fun afterCharge(
        attempt: PaymentAttempt,
        result: ChargeResult,
    ): PaymentAttempt {
        val firm = attempt.firmId
        val now = clock.instant()
        val ref = result.providerRef
        return when {
            result.outcome == ChargeResult.DECLINED -> {
                attempts.move(firm, attempt.id, AttemptChange(attempt.status, now, providerRef = ref))
                val reason = FailureReasons.of(result.failureCode)
                fail(attempt, reason)
                attempt.copy(status = AttemptStatus.FAILED, providerRef = ref, failureReason = reason, updatedAt = now)
            }
            result.outcome == ChargeResult.ACTION_REQUIRED && attempt.kind == AttemptKinds.CHARGE && result.actionUrl != null -> {
                val change = AttemptChange(AttemptStatus.REQUIRES_ACTION, now, providerRef = ref, actionUrl = result.actionUrl)
                attempts.move(firm, attempt.id, change)
                attempt.copy(status = AttemptStatus.REQUIRES_ACTION, providerRef = ref, actionUrl = result.actionUrl, updatedAt = now)
            }
            result.outcome == ChargeResult.ACTION_REQUIRED -> {
                attempts.move(firm, attempt.id, AttemptChange(attempt.status, now, providerRef = ref))
                fail(attempt, FailureReasons.AUTHENTICATION_FAILED)
                attempt.copy(status = AttemptStatus.FAILED, providerRef = ref, failureReason = FailureReasons.AUTHENTICATION_FAILED)
            }
            else -> {
                attempts.move(firm, attempt.id, AttemptChange(AttemptStatus.PENDING, now, providerRef = ref))
                attempt.copy(status = AttemptStatus.PENDING, providerRef = ref, updatedAt = now)
            }
        }
    }

    /** An active method is no longer used: removed by the system, its scheduled collections cancelled. */
    fun retire(
        method: SavedMethod,
        now: Instant,
    ) {
        methods.remove(method.firmId, method.id, Caller.system(method.firmId).actorId, now)
        attempts.cancelScheduled(method.firmId, method.id, FailureReasons.METHOD_REMOVED, now)
    }

    companion object {
        /** The notification key of a failed payment with a saved method, to the client group's portal contacts. */
        const val PAYMENT_FAILED_EVENT = "billing.invoice.payment_failed"
        private const val FAILED_NOTE = "payment_failed"
    }
}
