package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ExtraWorkKind
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.StoredRecord
import bg.taxfiller.billing.model.TransitionContext
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import java.time.Clock
import java.util.UUID

/**
 * The extra work an invoice carries follows the invoice: issuing it moves each piece open → billed (with `invoiceId`),
 * crediting it moves the pieces it billed back to open. These are the state machine's system-only moves (`bill`,
 * `unbill`), made in the invoice's transaction with a history line naming whoever issued or credited the invoice.
 */
class ExtraWorkBilling(
    private val store: RecordStore,
    private val clock: Clock,
) {
    /** Every piece of extra work [invoice]'s lines name becomes billed; one that is no longer open refuses the issue. */
    fun bill(
        caller: Caller,
        invoice: StoredRecord,
    ) {
        workIds(invoice).forEachIndexed { index, id ->
            val work = locked(caller, id) ?: throw ValidationFailedException("${InvoiceKind.LINES}[$index].extraWorkId", "not_found")
            move(caller, work, ExtraWorkKind.BILLED, invoice.id)
        }
    }

    /** The pieces [invoice] billed (only those of [lines], when given) go back to open, so a new invoice may bill them. */
    fun unbill(
        caller: Caller,
        invoice: StoredRecord,
        lines: Set<UUID>? = null,
    ) {
        invoice.data
            .path(InvoiceKind.LINES)
            .filter { lines == null || uuidIn(it, InvoiceLines.ID) in lines }
            .mapNotNull { uuidIn(it, InvoiceLines.EXTRA_WORK_ID) }
            .mapNotNull { locked(caller, it) }
            .filter { it.status == ExtraWorkKind.BILLED && uuidIn(it.data, ExtraWorkKind.INVOICE_ID) == invoice.id }
            .forEach { move(caller, it, ExtraWorkKind.OPEN, null) }
    }

    private fun workIds(invoice: StoredRecord): List<UUID> =
        invoice.data
            .path(InvoiceKind.LINES)
            .mapNotNull { uuidIn(it, InvoiceLines.EXTRA_WORK_ID) }

    private fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord? = store.reader.findForUpdate(ExtraWorkKind.table, caller.firmId, id)?.let(store.rows::toModel)

    private fun move(
        caller: Caller,
        work: StoredRecord,
        to: String,
        invoiceId: UUID?,
    ) {
        val transition = ExtraWorkKind.machine.move(work.status, to, TransitionContext(Caller.system(caller.firmId), work, emptyMap()))
        val data = work.data.deepCopy()
        if (invoiceId == null) data.remove(ExtraWorkKind.INVOICE_ID) else data.put(ExtraWorkKind.INVOICE_ID, invoiceId.toString())
        val now = clock.instant()
        val updated = work.copy(version = work.version + 1, status = transition.to, data = data, updatedAt = now)
        store.writer.update(ExtraWorkKind.table, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(caller.firmId, ExtraWorkKind.type, work.id),
            HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = work.status, to = transition.to),
        )
    }
}
