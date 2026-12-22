package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.event.LineChangeFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.LineChange
import bg.taxfiller.work.model.LineChangeReason
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestProgress
import bg.taxfiller.work.model.RequiredDocumentsSource
import bg.taxfiller.work.model.RequiredDocumentsUnavailableException
import bg.taxfiller.work.model.RequiredLine
import bg.taxfiller.work.model.ReturnLinePlan
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.repository.ClientCase
import bg.taxfiller.work.repository.ClientCaseStore
import bg.taxfiller.work.repository.DueSync
import bg.taxfiller.work.repository.ReturnSyncStore
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.MissingNode
import com.fasterxml.jackson.databind.node.ObjectNode
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.LocalDate
import java.util.UUID

/** The sync's timing: the debounce of `case.answered`, the batch of a sweep, the first and longest wait after a failure. */
data class ReturnSyncTiming(
    val debounce: Duration = Duration.ofSeconds(60),
    val batch: Int = 50,
    val retry: Duration = Duration.ofSeconds(60),
    val retryMax: Duration = Duration.ofHours(1),
)

/** What the sync uses besides the record core. */
data class ReturnSyncPorts(
    val source: RequiredDocumentsSource,
    val cases: ClientCaseStore,
    val queue: ReturnSyncStore,
    val commands: RecordCommandService,
    val writer: RequestWriter,
    val events: WorkEventRecorder,
    val flags: FeatureFlags,
    val json: ObjectMapper,
    val timing: ReturnSyncTiming,
)

/**
 * `ReturnRequestSync` (AF58, flag `portal.return_documents`, read per firm): one document request per firm client's
 * return (`kind return`, `caseId`; a unique index per firm, client group and case), its lines kept in step with
 * filing-service's required list ([ReturnLinePlan]) server to server, so the client cannot drop a line. A trigger
 * ([schedule]: `case.created` with a firm, `case.answered` debounced, a personal return job made, the answers unlocked)
 * writes a row of `return_sync`; [sweep] reads filing with the service's own token outside any transaction, then
 * applies the lines in the firm's transaction. Filing or identity not answering keeps the row for a later try (doubling
 * wait, at most [ReturnSyncTiming.retryMax]), so a trigger is never lost. Nothing changes while the case's answers are
 * locked; a cancelled request is left alone; nothing is made before a line is required. Every line change writes
 * `work.request.item_changed.v1` (reason `sync`); logs carry counts and codes only.
 */
class ReturnRequestSync(
    core: RecordCore,
    private val ports: ReturnSyncPorts,
) {
    private val log = LoggerFactory.getLogger(ReturnRequestSync::class.java)
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    /** Schedules [caseId] of [firmId] [after] from now (zero: at once); call inside the firm's transaction. */
    fun schedule(
        firmId: UUID,
        caseId: UUID,
        after: Duration = Duration.ZERO,
    ) {
        if (!on(firmId)) return
        ports.queue.schedule(firmId, caseId, clock.instant().plus(after))
    }

    /** `case.answered`: the sync after the debounce. */
    fun scheduleDebounced(
        firmId: UUID,
        caseId: UUID,
    ) = schedule(firmId, caseId, ports.timing.debounce)

    /** One pass over the due syncs; returns how many requests changed. */
    fun sweep(): Int {
        val due = transactions.withoutFirm { ports.queue.due(clock.instant(), ports.timing.batch) }
        return due.count(::syncOne)
    }

    private fun syncOne(due: DueSync): Boolean {
        val case = transactions.inFirm(due.firmId) { ports.cases.find(due.firmId, due.caseId) }
        if (case == null || case.locked || !on(due.firmId)) {
            transactions.inFirm(due.firmId) { ports.queue.done(due) }
            return false
        }
        val required =
            try {
                ports.source.required(due.caseId)
            } catch (e: RequiredDocumentsUnavailableException) {
                log.warn("return sync postponed reason={} attempts={}", e.reason, due.attempts + 1)
                transactions.inFirm(due.firmId) {
                    ports.queue.retry(
                        due.firmId,
                        due.caseId,
                        clock.instant().plus(wait(due.attempts)),
                        due.attempts + 1,
                    )
                }
                return false
            }
        return transactions.inFirm(due.firmId) {
            val changed = apply(case, required)
            ports.queue.done(due)
            changed
        }
    }

    private fun wait(attempts: Int): Duration {
        val doubled = ports.timing.retry.multipliedBy(1L shl attempts.coerceAtMost(MAX_SHIFT))
        return if (doubled > ports.timing.retryMax) ports.timing.retryMax else doubled
    }

    /** The return's request brought in step with [required]: made when a line is first required, else its lines updated. */
    fun apply(
        case: ClientCase,
        required: List<RequiredLine>,
    ): Boolean {
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        val system = Caller.system(case.firmId)
        val job = returnJob(case)
        val request = returnRequest(case)
        if (request == null) {
            val plan = ReturnLinePlan.plan(MissingNode.getInstance(), required, today)
            if (plan.items.isEmpty) return false
            val data = ports.json.createObjectNode()
            data.put(TITLE, "$TITLE_PREFIX ${case.taxYear}")
            data.put(RecordRules.CLIENT_ID, case.clientId.toString())
            job?.let { data.put(RequestRules.JOB_ID, it.id.toString()) }
            data.set<ObjectNode>(RequestKind.ITEMS, plan.items)
            val server =
                ports.json
                    .createObjectNode()
                    .put(
                        RequestKind.KIND,
                        RequestKind.KIND_RETURN,
                    ).put(RequestKind.CASE_ID, case.caseId.toString())
            val made = ports.commands.createIn(RequestKind, system, data, server)
            announce(made, plan.changes)
            return true
        }
        if (request.status == RequestKind.CANCELLED) return false
        val plan = ReturnLinePlan.plan(request.data.path(RequestKind.ITEMS), required, today)
        val data = request.data.deepCopy()
        data.set<ObjectNode>(RequestKind.ITEMS, plan.items)
        val linked = job != null && !request.data.hasNonNull(RequestRules.JOB_ID)
        job?.takeIf { linked }?.let { data.put(RequestRules.JOB_ID, it.id.toString()) }
        if (plan.changes.isEmpty() && !linked && data == request.data) return false
        val status = RequestProgress.statusAfter(request.status, plan.items)
        status?.let { RequestKind.receipts.move(request.status, it, TransitionContext(system, request, emptyMap())) }
        val saved = ports.writer.save(system, request, status ?: request.status, data)
        announce(saved, plan.changes)
        return true
    }

    private fun announce(
        request: StoredRecord,
        changes: List<LineChange>,
    ) {
        changes.forEach {
            val facts = LineChangeFacts(request.firmId, request.id, request.clientId!!, it.itemId, it.from, it.to, LineChangeReason.SYNC)
            ports.events.requestItemChanged(null, facts)
        }
    }

    /** The return's request, locked for the change. */
    private fun returnRequest(case: ClientCase): StoredRecord? =
        store.reader
            .withField(RecordTables.REQUEST, case.firmId, RequestKind.CASE_ID, case.caseId.toString())
            .firstOrNull { it.clientId == case.clientId }
            ?.let { store.reader.findForUpdate(RecordTables.REQUEST, case.firmId, it.id) }
            ?.let(store.rows::toModel)

    private fun returnJob(case: ClientCase): StoredRecord? =
        store.reader
            .withField(RecordTables.JOB, case.firmId, JobKind.CASE_ID, case.caseId.toString())
            .map(store.rows::toModel)
            .firstOrNull { it.clientId == case.clientId }

    private fun on(firmId: UUID): Boolean =
        ports.flags.enabled(FeatureFlags.WORK, firmId.toString(), emptySet()) &&
            ports.flags.enabled(FeatureFlags.RETURN_DOCUMENTS, firmId.toString(), emptySet())

    private companion object {
        const val TITLE = "title"
        const val TITLE_PREFIX = "personal_return"
        const val MAX_SHIFT = 16
    }
}
