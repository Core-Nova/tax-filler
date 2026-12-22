package bg.taxfiller.work.event

import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.work.dto.FilingCaseEvent
import bg.taxfiller.work.service.ReturnApprovals
import bg.taxfiller.work.service.ReturnCaseEvents
import bg.taxfiller.work.service.ReturnHolds
import bg.taxfiller.work.service.ReturnRequestSync
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.scheduling.annotation.Scheduled

/**
 * The individual client's return (AF58-AF60): filing-service's `case.created`, `case.answers_changed`, `case.status_changed`,
 * `case.awaiting_approval` and `case.approved` (stream FILING), and practice's `practice.client.status_changed.v1`. A
 * payload that cannot be read throws, so the consumer retries and finally gives up with a log line naming the subject only.
 */
class ReturnEventsListener(
    private val cases: ReturnCaseEvents,
    private val approvals: ReturnApprovals,
    private val holds: ReturnHolds,
    private val json: ObjectMapper,
) {
    fun onCaseCreated(event: Event) = cases.created(read(event))

    fun onCaseAnswersChanged(event: Event) = cases.answersChanged(read(event))

    fun onCaseStatusChanged(event: Event) = cases.statusChanged(read(event))

    fun onCaseAwaitingApproval(event: Event) = approvals.awaitingApproval(read(event))

    fun onCaseApproved(event: Event) = approvals.approved(read(event))

    fun onClientStatusChanged(event: Event) = holds.clientStatusChanged(json.readValue(event.data, ClientStatusChanged::class.java))

    private fun read(event: Event): FilingCaseEvent = json.readValue(event.data, FilingCaseEvent::class.java)
}

/** Runs the due syncs of the return's document requests (AF58). */
class ReturnSyncScheduler(
    private val sync: ReturnRequestSync,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.work.returns.sync-interval-ms:15000}")
    fun tick() {
        sync.sweep()
    }
}
