package bg.taxfiller.identity.event

import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.util.UUID

/**
 * The consent events of identity-service (V13, contracts/asyncapi/events.yaml). The subject sits under `user.>`, so it
 * travels on the IDENTITY stream identity already makes sure of. Data owners follow it: filing-service keeps the
 * `health_data` decision of each account and deletes the health answers when it is withdrawn.
 */
object ConsentEvents {
    const val DECIDED = "user.consent_decided"
}

/**
 * Payload of `user.consent_decided`: the account, the purpose, the version decided on, `given` or `withdrawn`, and when
 * ([occurredAt] is the time of the decision).
 * Ids and codes only: never an address, never the answers the consent covers.
 */
data class ConsentDecided(
    val eventId: UUID,
    val occurredAt: Instant,
    val userId: UUID,
    val purpose: String,
    val version: String,
    val decision: String,
)

/** Records a consent decision in the caller's transaction through identity's outbox. */
fun interface ConsentEventRecorder {
    fun decided(
        userId: UUID,
        purpose: String,
        version: String,
        decision: String,
        decidedAt: Instant,
    )
}

class OutboxConsentEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
) : ConsentEventRecorder {
    override fun decided(
        userId: UUID,
        purpose: String,
        version: String,
        decision: String,
        decidedAt: Instant,
    ) {
        val id = UUID.randomUUID()
        val event = ConsentDecided(id, decidedAt, userId, purpose, version, decision)
        outbox.add(id, ConsentEvents.DECIDED, json.writeValueAsString(event), decidedAt)
    }
}
