package bg.taxfiller.filing.event

import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.ErasureCompleted
import bg.taxfiller.messaging.ErasureEvents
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

class OutboxErasureEventRecorder(
    private val outbox: OutboxRepository,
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
        const val SERVICE = "filing-service"
    }
}
