package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.ChecklistStep
import bg.taxfiller.work.model.ChecklistView
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.StoredChecklist
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.ChecklistStore
import java.time.Instant
import java.util.UUID

/**
 * The checklist of a job (`/v1/checklists/{jobId}`): read with its own version, replaced as a whole with `If-Match`.
 * A step ticked now records who and when (account id, time); a step that stays ticked keeps them; unticking clears
 * them. A filed job's checklist is locked (409 `record_locked`, `job_filed`). A change writes a history line on the job
 * (`changes: [checklist]`, never the step texts). The job itself was decided before the handler.
 */
class ChecklistService(
    core: RecordCore,
    private val checklists: ChecklistStore,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun get(
        caller: Caller,
        jobId: UUID,
    ): ChecklistView =
        transactions.inFirm(caller.firmId) {
            val job = job(caller, jobId, forUpdate = false)
            ChecklistView(current(job, forUpdate = false), JobKind.ownLock(job))
        }

    fun save(
        caller: Caller,
        jobId: UUID,
        ifMatch: String?,
        steps: List<ChecklistStep>,
    ): ChecklistView =
        transactions.inFirm(caller.firmId) {
            val job = job(caller, jobId, forUpdate = true)
            val current = current(job, forUpdate = true)
            IfMatch.require(ifMatch, current.version)
            JobKind.ownLock(job)?.let { throw RecordLockedException(it.reason) }
            val now = clock.instant()
            val merged = merge(current.steps, steps, caller.sub, now)
            if (merged == current.steps) return@inFirm ChecklistView(current, null)
            val updated = current.copy(version = current.version + 1, steps = merged, updatedAt = now)
            checklists.save(store.rows.toRow(updated))
            val line = HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(CHECKLIST))
            store.activity.add(RecordRef(caller.firmId, JobKind.type, jobId), line)
            ChecklistView(updated, null)
        }

    /**
     * Adds steps (not ticked) after the existing ones, skipping a text the checklist already has; returns how many were
     * added. For a template applied to a job (AF38): the same lock and history line as [save], no `If-Match` (the add
     * is made on whatever is there). Runs inside the caller's firm transaction when there is one.
     */
    fun append(
        caller: Caller,
        jobId: UUID,
        texts: List<String>,
    ): Int =
        transactions.inFirm(caller.firmId) {
            val job = job(caller, jobId, forUpdate = true)
            JobKind.ownLock(job)?.let { throw RecordLockedException(it.reason) }
            val current = current(job, forUpdate = true)
            val have = current.steps.map { it.text }.toMutableSet()
            val added = texts.filter { have.add(it) }.map { ChecklistStep(it, false) }
            if (added.isEmpty()) return@inFirm 0
            val now = clock.instant()
            val updated = current.copy(version = current.version + 1, steps = current.steps + added, updatedAt = now)
            checklists.save(store.rows.toRow(updated))
            store.activity.add(
                RecordRef(caller.firmId, JobKind.type, jobId),
                HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(CHECKLIST)),
            )
            added.size
        }

    private fun job(
        caller: Caller,
        jobId: UUID,
        forUpdate: Boolean,
    ): StoredRecord {
        val row =
            if (forUpdate) {
                store.reader.findForUpdate(
                    JobKind.table,
                    caller.firmId,
                    jobId,
                )
            } else {
                store.reader.find(JobKind.table, caller.firmId, jobId)
            }
        return row?.let(store.rows::toModel) ?: throw NotFoundException()
    }

    /** The stored checklist, or an empty one at version 1 for a job that has none yet. */
    private fun current(
        job: StoredRecord,
        forUpdate: Boolean,
    ): StoredChecklist {
        val row = if (forUpdate) checklists.findForUpdate(job.firmId, job.id) else checklists.find(job.firmId, job.id)
        return row?.let(store.rows::toModel) ?: StoredChecklist(job.id, job.firmId, 1, emptyList(), job.createdAt)
    }

    /** [wanted] with who ticked each step: kept from the same ticked step before (by text), else [sub] now. */
    private fun merge(
        before: List<ChecklistStep>,
        wanted: List<ChecklistStep>,
        sub: String,
        now: Instant,
    ): List<ChecklistStep> {
        val ticked = before.filter { it.done }.groupBy { it.text }.mapValues { it.value.toMutableList() }
        return wanted.map { step ->
            if (!step.done) {
                ChecklistStep(step.text, false)
            } else {
                ticked[step.text]?.removeFirstOrNull() ?: ChecklistStep(step.text, true, sub, now)
            }
        }
    }

    private companion object {
        const val CHECKLIST = "checklist"
    }
}
