package bg.taxfiller.billing.event

import bg.taxfiller.billing.model.CaseSlotEvent
import bg.taxfiller.billing.model.SlotCase
import bg.taxfiller.billing.service.SlotService
import bg.taxfiller.messaging.Event
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * filing-service's `case.created`, `case.prepared` and `case.deleted` into the client slots (AC08). A case without a
 * workspace and a taxpayer (a personal one) takes no slot and is skipped. A payload that cannot be read throws, so the
 * consumer retries and finally gives up with a log line naming the subject only. Redeliveries and any order of the
 * three events leave the same rows (see V3__client_slots.sql).
 */
class CaseEventsListener(
    private val slots: SlotService,
    private val json: ObjectMapper,
) {
    fun onCreated(event: Event) = handle(event, slots::caseCreated)

    fun onPrepared(event: Event) = handle(event, slots::casePrepared)

    fun onDeleted(event: Event) = handle(event, slots::caseDeleted)

    private fun handle(
        event: Event,
        apply: (SlotCase) -> Unit,
    ) {
        val payload = json.readValue(event.data, CaseSlotEvent::class.java)
        val workspace = payload.workspaceId ?: return
        val taxpayer = payload.taxpayerId ?: return
        apply(SlotCase(workspace, payload.taxYear, taxpayer, payload.caseId, payload.occurredAt))
    }
}
