package bg.taxfiller.work.service

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.repository.ConsumedEvents
import java.util.UUID

/**
 * billing-service issued a firm invoice (`billing.firm_invoice.issued.v1`, AX10): each filed job its lines bill
 * (`jobIds`) moves to `invoiced` by the system (`invoice`, past the `job_filed` lock), with a history line naming
 * `system` and `work.job.status_changed.v1`. A job of another firm, gone or not filed is left alone; each event is handled
 * once per firm (`consumed_event`); nothing happens for a firm with `firm.work` off.
 */
class JobInvoicing(
    core: RecordCore,
    private val transitions: RecordTransitionService,
    private val consumed: ConsumedEvents,
    private val flags: FeatureFlags,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun invoiceIssued(event: FirmInvoiceEvent) {
        val jobIds = event.jobIds.orEmpty()
        if (jobIds.isEmpty() || !flags.enabled(FeatureFlags.WORK, event.firmId.toString(), emptySet())) return
        transactions.inFirm(event.firmId) {
            if (consumed.firstTime(event.firmId, event.eventId, BillingEvents.FIRM_INVOICE_ISSUED, clock.instant())) {
                jobIds.distinct().forEach { invoice(event.firmId, it) }
            }
        }
    }

    private fun invoice(
        firmId: UUID,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(JobKind.table, firmId, jobId)?.let(store.rows::toModel) ?: return
        if (job.status != JobKind.FILED) return
        transitions.moveIn(JobKind, Caller.system(firmId), job, MoveCommand(JobKind.INVOICED, emptyMap(), null, overLock = true))
    }
}
