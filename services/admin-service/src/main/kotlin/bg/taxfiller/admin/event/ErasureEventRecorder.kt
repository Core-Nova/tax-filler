package bg.taxfiller.admin.event

import bg.taxfiller.messaging.ErasureCompleted
import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/** Records `user.erasure_completed` in the outbox, in the caller's transaction. */
interface ErasureEventRecorder {
    fun erasureCompleted(
        userId: UUID,
        at: Instant,
    )
}

/** Event id, time, user id and the service name; nothing else (contracts/asyncapi/events.yaml, `ErasureCompleted`). */
class OutboxErasureEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
) : ErasureEventRecorder {
    override fun erasureCompleted(
        userId: UUID,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        outbox.add(id, ErasureEvents.ERASURE_COMPLETED, json.writeValueAsString(ErasureCompleted(id, at, userId, SERVICE)), at)
    }

    companion object {
        const val SERVICE = "admin-service"
    }
}
