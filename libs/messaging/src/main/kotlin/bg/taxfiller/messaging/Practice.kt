package bg.taxfiller.messaging

import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of practice-service (AX06, contracts/asyncapi/events.yaml): a client moved to another status, the members
 * who may see a client changed. Stream `PRACTICE`, subjects `practice.>`; the firm services keep their `client_access`
 * projection from them, so they are kept 30 days like the member events. Ids and status codes only, never a name.
 */
object PracticeEvents {
    const val STREAM = "PRACTICE"
    const val CLIENT_STATUS_CHANGED = "practice.client.status_changed.v1"
    const val CLIENT_ACCESS_CHANGED = "practice.client.access_changed.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("practice.>"), RETENTION)
}

/** Payload of `practice.client.status_changed.v1`. [actorId] is the person who acted (token `act.sub`, else `sub`). */
data class ClientStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val clientId: UUID,
    val from: String,
    val to: String,
)

/**
 * Payload of `practice.client.access_changed.v1`: [memberIds] are the account ids (token `sub`) assigned to the client
 * after the change; when [restricted], only they (and roles holding `client.restricted.read`) may see it.
 */
data class ClientAccessChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val clientId: UUID,
    val restricted: Boolean,
    val memberIds: List<String>,
)
