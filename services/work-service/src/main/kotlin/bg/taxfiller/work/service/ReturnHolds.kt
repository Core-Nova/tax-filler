package bg.taxfiller.work.service

import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.work.model.ClientStatuses
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.repository.ClientStatusStore
import bg.taxfiller.work.repository.ConsumedEvents

/** What the AML hold uses besides the record core. */
data class ReturnHoldPorts(
    val statuses: ClientStatusStore,
    val jobs: JobServerFields,
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
)

/**
 * The AML hold of a personal return job (AF59): practice's `practice.client.status_changed.v1` keeps `client_status`
 * (a later change never overwrites a newer one), and the move `to: client` clears the `aml` hold from the client group's
 * jobs (a history line naming `holds`), so they may start. Once per event; nothing for a firm with `firm.work` off.
 */
class ReturnHolds(
    core: RecordCore,
    private val ports: ReturnHoldPorts,
) {
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    fun clientStatusChanged(event: ClientStatusChanged) {
        if (!ports.flags.enabled(FeatureFlags.WORK, event.firmId.toString(), emptySet())) return
        transactions.inFirm(event.firmId) {
            if (ports.consumed.firstTime(event.firmId, event.eventId, PracticeEvents.CLIENT_STATUS_CHANGED, clock.instant())) {
                ports.statuses.set(event.firmId, event.clientId, event.to, event.occurredAt)
                if (event.to == ClientStatuses.CLIENT) release(event)
            }
        }
    }

    private fun release(event: ClientStatusChanged) {
        store.reader
            .withField(RecordTables.JOB, event.firmId, CLIENT_ID, event.clientId.toString())
            .filter { row ->
                store.rows
                    .toModel(row)
                    .data
                    .path(JobKind.HOLDS)
                    .any { it.asText() == JobKind.HOLD_AML }
            }.forEach { row ->
                val job = ports.jobs.locked(event.firmId, row.id) ?: return@forEach
                ports.jobs.edit(job, JobKind.HOLDS) { data ->
                    val left = data.path(JobKind.HOLDS).map { it.asText() }.filter { it != JobKind.HOLD_AML }
                    if (left.isEmpty()) data.remove(JobKind.HOLDS) else data.putArray(JobKind.HOLDS).apply { left.forEach(::add) }
                }
            }
    }

    private companion object {
        const val CLIENT_ID = "clientId"
    }
}
