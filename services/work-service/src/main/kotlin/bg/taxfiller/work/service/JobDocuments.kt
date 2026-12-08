package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * A job's `documents` ({received, expected}): the items of its requests that are not cancelled. Recounted in the
 * transaction of every request change; a filed job keeps what it had. A changed count gives the job a new version and
 * a history line (`changes: [documents]`).
 */
class JobDocuments(
    private val store: RecordStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    fun recount(
        caller: Caller,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(RecordTables.JOB, caller.firmId, jobId)?.let(store.rows::toModel) ?: return
        if (JobKind.ownLock(job) != null) return
        val items =
            store.reader
                .withField(RecordTables.REQUEST, caller.firmId, RequestRules.JOB_ID, jobId.toString())
                .filter { it.status != RequestKind.CANCELLED }
                .flatMap {
                    store.rows
                        .toModel(it)
                        .data
                        .path(RequestKind.ITEMS)
                }
        val counts =
            json.createObjectNode().apply {
                put(RECEIVED, items.count { it.path(RequestRules.RECEIVED).asBoolean(false) })
                put(EXPECTED, items.size)
            }
        if (job.data.path(DOCUMENTS) == counts) return
        val now = clock.instant()
        val data = job.data.deepCopy().apply { set<JsonNode>(DOCUMENTS, counts) }
        store.writer.update(RecordTables.JOB, store.rows.toRow(job.copy(version = job.version + 1, data = data, updatedAt = now)))
        val line = HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = listOf(DOCUMENTS))
        store.activity.add(RecordRef(caller.firmId, JobKind.type, jobId), line)
    }

    private companion object {
        const val DOCUMENTS = "documents"
        const val RECEIVED = "received"
        const val EXPECTED = "expected"
    }
}
