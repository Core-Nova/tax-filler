package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.work.model.Actor
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Changes a read-only field of a job as the system (AF59: the return's `caseId` once filing announces the case, the
 * `holds` cleared once the client is accepted): a new version and a history line naming the field, nothing else (no
 * rules run: the status does not change). Call inside the firm's transaction.
 */
class JobServerFields(
    core: RecordCore,
) {
    private val store = core.store
    private val clock = core.clock

    /** The job [jobId] of [firmId], locked for the change, or null when there is none. */
    fun locked(
        firmId: UUID,
        jobId: UUID,
    ): StoredRecord? = store.reader.findForUpdate(JobKind.table, firmId, jobId)?.let(store.rows::toModel)

    /** Applies [change] to the job's data and stores it when it changed; the history line names [field]. */
    fun edit(
        job: StoredRecord,
        field: String,
        change: (ObjectNode) -> Unit,
    ): StoredRecord {
        val data = job.data.deepCopy()
        change(data)
        if (data == job.data) return job
        val now = clock.instant()
        val updated = job.copy(version = job.version + 1, data = data, updatedAt = now)
        store.writer.update(JobKind.table, store.rows.toRow(updated))
        store.activity.add(
            RecordRef(job.firmId, JobKind.type, job.id),
            HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.EDITED, changes = listOf(field)),
        )
        return updated
    }
}
