package bg.taxfiller.identity.event

import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.UserDeleted
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/**
 * Records the account events that must not be lost. Writes an outbox row in the caller's transaction; the
 * relay publishes it, so a rolled-back deletion announces nothing and a committed one is announced at least once.
 */
interface UserEventRecorder {
    fun userDeleted(
        userId: UUID,
        at: Instant,
    )
}

class OutboxUserEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
) : UserEventRecorder {
    override fun userDeleted(
        userId: UUID,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        outbox.add(id, ErasureEvents.USER_DELETED, json.writeValueAsString(UserDeleted(id, at, userId)), at)
    }
}
