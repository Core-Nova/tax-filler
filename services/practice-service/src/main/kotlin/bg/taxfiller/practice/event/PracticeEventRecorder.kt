package bg.taxfiller.practice.event

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.PracticeEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * Records practice-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and status codes only: never a name, an e-mail or a note.
 */
interface PracticeEventRecorder {
    fun clientStatusChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        from: String,
        to: String,
    )

    fun clientAccessChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        restricted: Boolean,
        memberIds: List<String>,
    )
}

class OutboxPracticeEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : PracticeEventRecorder {
    override fun clientStatusChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        from: String,
        to: String,
    ) {
        val id = UUID.randomUUID()
        add(id, PracticeEvents.CLIENT_STATUS_CHANGED, ClientStatusChanged(id, clock.instant(), firmId, actorId, clientId, from, to))
    }

    override fun clientAccessChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        restricted: Boolean,
        memberIds: List<String>,
    ) {
        val id = UUID.randomUUID()
        val payload = ClientAccessChanged(id, clock.instant(), firmId, actorId, clientId, restricted, memberIds)
        add(id, PracticeEvents.CLIENT_ACCESS_CHANGED, payload)
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())
}
