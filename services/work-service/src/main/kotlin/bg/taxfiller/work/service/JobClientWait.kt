package bg.taxfiller.work.service

import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import java.util.UUID

/**
 * The job's "waiting on client" (AF09, flag `firm.document_requests`, read per firm). A request linked to a job that
 * goes out (made or reopened) puts a job in progress back to `waiting`; when the last required line of the job's last
 * open request has a file, a waiting job starts. Both are the system's moves, so the history names `system`, the job's
 * `work.job.status_changed.v1` follows and a job past the review stage is never touched. A job that was waiting for
 * something else starts only when every request of it that is not cancelled is complete.
 */
class JobClientWait(
    private val store: RecordStore,
    private val moves: () -> RecordTransitionService,
    private val flags: FeatureFlags,
) {
    /** A request for [jobId] went out: a job in progress waits for the client. */
    fun requestSent(
        firmId: UUID,
        jobId: UUID,
    ) {
        if (!on(firmId)) return
        val job = store.reader.findForUpdate(RecordTables.JOB, firmId, jobId)?.let(store.rows::toModel) ?: return
        if (job.status != JobKind.IN_PROGRESS) return
        moves().moveIn(JobKind, Caller.system(firmId), job, MoveCommand(JobKind.WAITING, emptyMap(), null))
    }

    /** A request for [jobId] is complete: the job starts when nothing else it asked for is still open. */
    fun requestComplete(
        firmId: UUID,
        jobId: UUID,
    ) {
        if (!on(firmId)) return
        val job = store.reader.findForUpdate(RecordTables.JOB, firmId, jobId)?.let(store.rows::toModel) ?: return
        if (job.status != JobKind.WAITING || !job.data.path(JobKind.HOLDS).isEmpty) return
        val open =
            store.reader
                .withField(RecordTables.REQUEST, firmId, RequestRules.JOB_ID, jobId.toString())
                .any { it.status != RequestKind.CANCELLED && it.status != RequestKind.COMPLETE }
        if (!open) moves().moveIn(JobKind, Caller.system(firmId), job, MoveCommand(JobKind.IN_PROGRESS, emptyMap(), null))
    }

    private fun on(firmId: UUID) = flags.enabled(FeatureFlags.DOCUMENT_REQUESTS, firmId.toString(), emptySet())
}

/** What a request keeps in step on its job: the document count and the job's waiting status. */
data class RequestJobLinks(
    val documents: JobDocuments,
    val waiting: JobClientWait,
)
