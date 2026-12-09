package bg.taxfiller.practice.event

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.service.AmlApprovalService
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * compliance-service's `compliance.aml.approved.v1` into the AML gate: the group is cleared and a waiting prospect
 * becomes a client. A payload that cannot be read throws, so the consumer retries and finally gives up with a log line
 * naming the subject only.
 */
class ComplianceEventsListener(
    private val approvals: AmlApprovalService,
    private val json: ObjectMapper,
) {
    fun onAmlApproved(event: Event) {
        approvals.approved(json.readValue(event.data, AmlFileEvent::class.java))
    }
}
