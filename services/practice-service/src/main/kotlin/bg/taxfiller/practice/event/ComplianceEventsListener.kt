package bg.taxfiller.practice.event

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.service.AmlClearanceService
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * compliance-service's `compliance.aml.approved.v1` into the AML gate: the group is cleared and a waiting prospect
 * becomes a client; `compliance.aml.clearance_ended.v1` ends the clearance. A payload that cannot be read throws, so the consumer retries and finally gives up with a log line
 * naming the subject only.
 */
class ComplianceEventsListener(
    private val clearances: AmlClearanceService,
    private val json: ObjectMapper,
) {
    fun onAmlApproved(event: Event) {
        clearances.approved(json.readValue(event.data, AmlFileEvent::class.java))
    }

    /** `compliance.aml.clearance_ended.v1` (V47): the approval no longer counts, so no new work starts. */
    fun onAmlClearanceEnded(event: Event) {
        clearances.ended(json.readValue(event.data, AmlFileEvent::class.java))
    }
}
