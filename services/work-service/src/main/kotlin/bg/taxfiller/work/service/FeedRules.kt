package bg.taxfiller.work.service

import bg.taxfiller.work.event.MeetingFacts
import bg.taxfiller.work.event.SearchDocFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.StoredRecord
import java.time.Instant

/**
 * Wraps the rules of jobs and tells the search feed (AX12) what a job is called, in the transaction of the change:
 * upserted on create and when its title or status changed, removed on delete. The label is `data.title`, as work shows
 * it unsealed (`<serviceKey> <period>` for a job made from a proposal); nothing else leaves the service.
 */
class JobSearchFeedRules(
    private val inner: RecordRules,
    private val events: WorkEventRecorder,
) : RecordRules by inner {
    override fun saved(change: RecordChange) {
        inner.saved(change)
        val before = change.before
        val after = change.after
        val actor = change.caller.eventActorId
        when {
            after == null -> before?.let { events.searchDocRemoved(actor, facts(it)) }
            before == null || titleOf(before) != titleOf(after) || before.status != after.status ->
                events.searchDocUpserted(actor, facts(after))
        }
    }

    private fun facts(job: StoredRecord) = SearchDocFacts(job.firmId, DOC_TYPE, job.id, job.clientId, job.status, titleOf(job))

    private fun titleOf(job: StoredRecord): String? =
        job.data
            .path("title")
            .takeIf { it.isTextual }
            ?.asText()

    private companion object {
        const val DOC_TYPE = "job"
    }
}

/**
 * Wraps the rules of meetings and announces every create, change, move and delete as `work.meeting.changed.v1`
 * (client, host, start, end, status; never title, place or notes), for insights-service's planner.
 */
class MeetingFeedRules(
    private val inner: RecordRules,
    private val events: WorkEventRecorder,
) : RecordRules by inner {
    override fun saved(change: RecordChange) {
        inner.saved(change)
        val meeting = change.after ?: change.before ?: return
        val clientId = meeting.clientId ?: return
        val start = startOf(meeting) ?: return
        val facts =
            MeetingFacts(
                meeting.firmId,
                meeting.id,
                clientId,
                meeting.data
                    .path("hostId")
                    .takeIf { it.isTextual }
                    ?.asText(),
                start,
                meeting.data
                    .path("end")
                    .takeIf { it.isTextual }
                    ?.let { runCatching { Instant.parse(it.asText()) }.getOrNull() },
                meeting.status,
                change.after == null,
            )
        events.meetingChanged(change.caller.eventActorId, facts)
    }

    private fun startOf(meeting: StoredRecord): Instant? =
        meeting.data
            .path("start")
            .takeIf { it.isTextual }
            ?.let { runCatching { Instant.parse(it.asText()) }.getOrNull() }
}
