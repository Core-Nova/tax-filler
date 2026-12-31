package bg.taxfiller.identity.event

import bg.taxfiller.identity.model.DeletionStep
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FirmErasureRequested
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RecipientAudience
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/** What identity tells the services about a deletion (V48), through its outbox in the caller's transaction. Ids only. */
interface FirmErasureEventRecorder {
    /** May it be deleted? [FirmErasure.round] is the round being asked. */
    fun asked(
        erasure: FirmErasure,
        at: Instant,
    )

    /** It is deleted now: `identity.firm.deleted.v1` or `identity.firm.client_deleted.v1`. */
    fun deleted(
        erasure: FirmErasure,
        at: Instant,
    )

    /** `notify.requested` to [recipients], partners now or lately: neutral, with no ids for the text and nobody named. */
    fun partnersTold(
        step: DeletionStep,
        firmId: UUID,
        recipients: List<UUID>,
        at: Instant,
    )
}

class OutboxFirmErasureEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
) : FirmErasureEventRecorder {
    override fun asked(
        erasure: FirmErasure,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        val payload = FirmErasureRequested(id, at, erasure.firmId, erasure.id, erasure.clientId, erasure.round)
        outbox.add(id, FirmErasureEvents.REQUESTED, json.writeValueAsString(payload), at)
    }

    override fun deleted(
        erasure: FirmErasure,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        val client = erasure.clientId
        if (client == null) {
            val payload = FirmDeleted(id, at, erasure.firmId, erasure.id, erasure.round, erasure.taxpayerIds)
            outbox.add(id, FirmErasureEvents.FIRM_DELETED, json.writeValueAsString(payload), at)
        } else {
            val payload = FirmClientDeleted(id, at, erasure.firmId, erasure.id, client, erasure.round)
            outbox.add(id, FirmErasureEvents.CLIENT_DELETED, json.writeValueAsString(payload), at)
        }
    }

    override fun partnersTold(
        step: DeletionStep,
        firmId: UUID,
        recipients: List<UUID>,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        val people = recipients.map { it.toString() }
        val payload = NotifyRequested(id, at, firmId, null, step.eventKey, people, emptyMap(), RecipientAudience.MEMBER)
        outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(payload), at)
    }
}
