package bg.taxfiller.work.service

import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.work.dto.FilingCaseEvent
import bg.taxfiller.work.model.CaseStatuses
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.repository.ClientCase
import bg.taxfiller.work.repository.ClientCaseStore
import bg.taxfiller.work.repository.ConsumedEvents
import java.util.UUID

/** What the case events use besides the record core. */
data class ReturnCasePorts(
    val cases: ClientCaseStore,
    val sync: ReturnRequestSync,
    val jobs: JobServerFields,
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
    /** The catalogue service of a personal return job (`taxfiller.work.returns.service-key`). */
    val serviceKey: String,
)

/**
 * filing-service's case events for a firm's client's return (AF58, AF59). `case.created` with `firmId` and
 * `firmClientId` records the case in `client_case` (once per event), gives a personal return job of the same client
 * group and year that has no case yet its `caseId` (flag `portal.journey`) and schedules the return's sync; a job being
 * made for the client group at the same moment is waited for ([ClientCaseStore.lockClient]).
 * `case.answers_changed` (every saved answer of a firm client's case; `case.answered` is only a case's first answer, so it
 * is not consumed) schedules the sync after the debounce; an event without `firmId` has its firm looked up in `client_case`.
 * `case.status_changed` locks the case's lines from `awaiting_client_approval` on ([CaseStatuses.LOCKED]) and a move
 * back unlocks them and syncs again. A case no firm knows, or a firm with `firm.work` off, changes nothing.
 */
class ReturnCaseEvents(
    core: RecordCore,
    private val ports: ReturnCasePorts,
) {
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    fun created(event: FilingCaseEvent) {
        val firmId = event.firmId ?: return
        val clientId = event.firmClientId ?: return
        val year = event.taxYear ?: return
        if (!work(firmId)) return
        transactions.inFirm(firmId) {
            if (ports.consumed.firstTime(firmId, event.eventId, CaseEvents.CREATED, clock.instant())) {
                val case = ClientCase(firmId, event.caseId, clientId, year, locked = false)
                ports.cases.lockClient(firmId, clientId)
                ports.cases.link(case, event.taxpayerId, clock.instant())
                if (ports.flags.enabled(FeatureFlags.JOURNEY, firmId.toString(), emptySet())) linkJob(case)
                ports.sync.schedule(firmId, event.caseId)
            }
        }
    }

    fun answersChanged(event: FilingCaseEvent) {
        val firmId = event.firmId ?: transactions.withoutFirm { ports.cases.firmOf(event.caseId) } ?: return
        if (!work(firmId)) return
        transactions.inFirm(firmId) { ports.sync.scheduleDebounced(firmId, event.caseId) }
    }

    fun statusChanged(event: FilingCaseEvent) {
        val firmId = event.firmId ?: return
        val to = event.to ?: return
        if (!work(firmId)) return
        transactions.inFirm(firmId) {
            val case = ports.cases.find(firmId, event.caseId) ?: return@inFirm
            val locked = to in CaseStatuses.LOCKED
            if (locked == case.locked) return@inFirm
            ports.cases.lock(firmId, event.caseId, locked)
            if (!locked) ports.sync.schedule(firmId, event.caseId)
        }
    }

    /** The client group's personal return job of the case's year without a case gets it (the oldest first). */
    private fun linkJob(case: ClientCase) {
        val job =
            store.reader
                .withField(RecordTables.JOB, case.firmId, CLIENT_ID, case.clientId.toString())
                .map(store.rows::toModel)
                .firstOrNull {
                    it.data.path(SERVICE_KEY).asText("") == ports.serviceKey &&
                        it.data
                            .path(PERIOD)
                            .asText("")
                            .startsWith(case.taxYear.toString()) &&
                        !it.data.hasNonNull(JobKind.CASE_ID)
                } ?: return
        val current = ports.jobs.locked(case.firmId, job.id) ?: return
        ports.jobs.edit(current, JobKind.CASE_ID) { it.put(JobKind.CASE_ID, case.caseId.toString()) }
    }

    private fun work(firmId: UUID): Boolean = ports.flags.enabled(FeatureFlags.WORK, firmId.toString(), emptySet())

    private companion object {
        const val CLIENT_ID = "clientId"
        const val SERVICE_KEY = "serviceKey"
        const val PERIOD = "period"
    }
}
