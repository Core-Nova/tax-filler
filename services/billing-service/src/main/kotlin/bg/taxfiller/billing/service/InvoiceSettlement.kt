package bg.taxfiller.billing.service

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.InvoiceEventSubjects
import bg.taxfiller.billing.event.InvoiceFacts
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.Payment
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.billing.repository.PaymentStore
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** Where a payment came from and its reference (a bank or provider reference, never card data). */
data class PaymentOrigin(
    val source: String,
    val reference: String?,
)

/**
 * What payments and notes do to an invoice: each payment is stored, `paid` grows by it, and the invoice moves by the state machine's
 * system-only moves: issued → partial while something is still open, → paid when the payments reach the total (with
 * `paidOn` and `billing.firm_invoice.paid.v1`); every payment that leaves something open (the first part payment and each
 * further one, also on an overdue invoice) publishes `billing.firm_invoice.partly_paid.v1` instead, ids only (AX12); an overdue invoice stays overdue until paid. The history line names
 * whoever recorded it (`system` for the provider) and the field `paid`, never the amount. Runs inside the firm's
 * transaction with the invoice read for update.
 */
class InvoiceSettlement(
    private val store: RecordStore,
    private val payments: PaymentStore,
    private val events: BillingEventRecorder,
    private val clock: Clock,
) {
    /** Stores the payment of [entry] and settles [invoice] with it when it still takes payments; returns the invoice. */
    fun record(
        caller: Caller,
        invoice: StoredRecord,
        entry: PaymentEntry,
        origin: PaymentOrigin,
    ): StoredRecord {
        val clientId = invoice.clientId ?: error("an invoice always has a client group")
        val payment =
            Payment(
                UUID.randomUUID(),
                invoice.firmId,
                clientId,
                invoice.id,
                entry.amount,
                entry.currency,
                entry.paidOn,
                entry.method,
                origin.source,
                origin.reference,
                caller.actorId,
                clock.instant(),
            )
        payments.insert(payment)
        return if (InvoiceKind.isPayable(invoice)) settle(caller, invoice, entry) else invoice
    }

    /** What is still open on [invoice]: its total less its credit notes and less what its payments add up to. */
    fun open(invoice: StoredRecord): BigDecimal = owedIn(invoice.data) - paidOf(invoice)

    /** The currency of [invoice] (the year it was issued in). */
    fun currencyOf(invoice: StoredRecord): String = invoice.data.path(InvoiceKind.CURRENCY).asText()

    private fun settle(
        caller: Caller,
        invoice: StoredRecord,
        entry: PaymentEntry,
    ): StoredRecord {
        val paid = paidOf(invoice) + entry.amount
        val to =
            when {
                paid >= owedIn(invoice.data) -> InvoiceKind.PAID
                invoice.status == InvoiceKind.ISSUED -> InvoiceKind.PARTIAL
                else -> invoice.status
            }
        val data = invoice.data.deepCopy()
        data
            .putObject(InvoiceKind.PAID_AMOUNT)
            .put(InvoiceLines.AMOUNT, InvoiceMath.text(paid))
            .put(InvoiceLines.CURRENCY, currencyOf(invoice))
        val changes = mutableListOf(InvoiceKind.PAID_AMOUNT)
        if (to == InvoiceKind.PAID) {
            data.put(InvoiceKind.PAID_ON, entry.paidOn.toString())
            changes += InvoiceKind.PAID_ON
        }
        val updated = written(caller, invoice, InvoiceUpdate(to, data, changes))
        val subject = if (to == InvoiceKind.PAID) BillingEvents.FIRM_INVOICE_PAID else InvoiceEventSubjects.PARTLY_PAID
        events.invoice(subject, caller.eventActorId, InvoiceFacts(invoice.firmId, invoice.id, invoice.clientId!!))
        return updated
    }

    /**
     * [invoice] after a credit note in part ([data] with the note entered, V50): when its payments now cover what is
     * owed it becomes paid (`paidOn` the day of the note, `billing.firm_invoice.paid.v1`, which also ends a pause on
     * overdue); else it stays as it was, open for less. A paid one stays paid: what was paid above the rest may be refunded.
     */
    fun credited(
        caller: Caller,
        invoice: StoredRecord,
        data: ObjectNode,
        reason: String,
    ): StoredRecord {
        val settles = InvoiceKind.isPayable(invoice) && paidOf(invoice) >= owedIn(data)
        val changes = mutableListOf(InvoiceKind.CREDITED_AMOUNT, InvoiceKind.CREDIT_NOTE_IDS)
        if (!settles) return written(caller, invoice, InvoiceUpdate(invoice.status, data, changes, reason))
        data.put(InvoiceKind.PAID_ON, LocalDate.now(clock.withZone(SOFIA)).toString())
        changes += InvoiceKind.PAID_ON
        val updated = written(caller, invoice, InvoiceUpdate(InvoiceKind.PAID, data, changes, reason))
        events.invoice(
            BillingEvents.FIRM_INVOICE_PAID,
            caller.eventActorId,
            InvoiceFacts(invoice.firmId, invoice.id, invoice.clientId ?: error("an invoice always has a client group")),
        )
        return updated
    }

    /** [invoice] with debit note [noteId] named on it; what is owed on the note is owed there, so nothing else changes. */
    fun debited(
        caller: Caller,
        invoice: StoredRecord,
        noteId: UUID,
        reason: String,
    ): StoredRecord {
        val data = invoice.data.deepCopy()
        data.withArray(InvoiceKind.DEBIT_NOTE_IDS).add(noteId.toString())
        return written(caller, invoice, InvoiceUpdate(invoice.status, data, listOf(InvoiceKind.DEBIT_NOTE_IDS), reason))
    }

    /** Stores [update] of [invoice] with its history line; a new status is a system move and goes to the search feed. */
    private fun written(
        caller: Caller,
        invoice: StoredRecord,
        update: InvoiceUpdate,
    ): StoredRecord {
        val to = update.status
        if (to != invoice.status) {
            InvoiceKind.machine.move(invoice.status, to, TransitionContext(Caller.system(invoice.firmId), invoice, emptyMap()))
        }
        val now = clock.instant()
        val updated = invoice.copy(version = invoice.version + 1, status = to, data = update.data, updatedAt = now)
        store.writer.update(InvoiceKind.table, store.rows.toRow(updated))
        val line =
            if (to == invoice.status) {
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = update.changes, note = update.note)
            } else {
                HistoryLine(
                    now,
                    caller.actorId,
                    HistoryKind.TRANSITION,
                    from = invoice.status,
                    to = to,
                    changes = update.changes,
                    note = update.note,
                )
            }
        store.activity.add(RecordRef(invoice.firmId, InvoiceKind.type, invoice.id), line)
        if (to != invoice.status) InvoiceSearch.upsert(events, caller.eventActorId, updated)
        return updated
    }

    private fun paidOf(invoice: StoredRecord): BigDecimal = amountIn(invoice.data, InvoiceKind.PAID_AMOUNT)

    /** What a change of a stored invoice writes: its status and data, and the history line's field names and note. */
    private class InvoiceUpdate(
        val status: String,
        val data: ObjectNode,
        val changes: List<String>,
        val note: String? = null,
    )

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
