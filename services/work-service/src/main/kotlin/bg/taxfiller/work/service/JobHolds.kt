package bg.taxfiller.work.service

import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.ProjectionClock
import bg.taxfiller.records.RecordRef
import bg.taxfiller.work.model.Actor
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.repository.BillingHolds
import bg.taxfiller.work.repository.ConsumedEvents
import java.util.UUID

/** Where the holds and the events already handled live. */
data class HoldPorts(
    val holds: BillingHolds,
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
    /** When each invoice was last settled: an `overdue` from before it holds nothing. */
    val clock: ProjectionClock,
)

/**
 * billing-service's "pause on overdue" (AX10): `billing.firm_invoice.overdue.v1` with `pauseWork` holds the invoice's
 * client group, so every job created for it meanwhile is marked `billingHold` (by [JobRules]); `paid` or `credited`
 * releases the invoice's hold, and when the client's last hold goes the mark is cleared from its jobs by the system (a
 * history line naming the field). Jobs that existed before the hold keep going. Each event is handled once per firm;
 * nothing happens for a firm with `firm.work` off.
 */
class JobHolds(
    core: RecordCore,
    private val ports: HoldPorts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun overdue(
        event: FirmInvoiceEvent,
        subject: String,
    ) {
        if (event.pauseWork != true) return
        handleOnce(event, subject) {
            val settledSince = ports.clock.passed(event.firmId, SETTLED, event.invoiceId.toString(), event.occurredAt)
            if (!settledSince) ports.holds.hold(event.firmId, event.clientId, event.invoiceId, clock.instant())
        }
    }

    /** `paid` or `credited`: the invoice no longer holds its client group. */
    fun settled(
        event: FirmInvoiceEvent,
        subject: String,
    ) {
        handleOnce(event, subject) {
            ports.clock.advance(event.firmId, SETTLED, event.invoiceId.toString(), event.occurredAt)
            val clientId = ports.holds.release(event.firmId, event.invoiceId)
            if (clientId != null && !ports.holds.held(event.firmId, clientId)) {
                ports.holds.heldJobs(event.firmId, clientId).forEach { unmark(event.firmId, it) }
            }
        }
    }

    private fun handleOnce(
        event: FirmInvoiceEvent,
        subject: String,
        work: () -> Unit,
    ) {
        if (!ports.flags.enabled(FeatureFlags.WORK, event.firmId.toString(), emptySet())) return
        transactions.inFirm(event.firmId) {
            if (ports.consumed.firstTime(event.firmId, event.eventId, subject, clock.instant())) work()
        }
    }

    private fun unmark(
        firmId: UUID,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(JobKind.table, firmId, jobId)?.let(store.rows::toModel) ?: return
        val data = job.data.deepCopy()
        data.remove(JobKind.BILLING_HOLD)
        val now = clock.instant()
        val updated = job.copy(version = job.version + 1, data = data, updatedAt = now)
        store.writer.update(JobKind.table, store.rows.toRow(updated))
        val line = HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.EDITED, changes = listOf(JobKind.BILLING_HOLD))
        store.activity.add(RecordRef(firmId, JobKind.type, jobId), line)
    }

    private companion object {
        const val SETTLED = "invoice_settled"
    }
}
