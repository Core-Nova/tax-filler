package bg.taxfiller.messaging

import java.time.Instant
import java.util.UUID

/**
 * Account erasure (M14, contracts/asyncapi/events.yaml). identity-service publishes `user.deleted` when an
 * account owner deletes their account; every service that holds data of that user erases it and answers with
 * `user.erasure_completed`. Both travel on the IDENTITY stream (`user.>`). Ids and timestamps only.
 */
object ErasureEvents {
    const val STREAM = IdentityEvents.STREAM
    const val USER_DELETED = "user.deleted"
    const val ERASURE_COMPLETED = "user.erasure_completed"
}

/** Payload of `user.deleted`: erase everything of [userId]. */
data class UserDeleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val userId: UUID,
)

/** Payload of `user.erasure_completed`: [service] holds nothing of [userId] any more. */
data class ErasureCompleted(
    val eventId: UUID,
    val occurredAt: Instant,
    val userId: UUID,
    val service: String,
)
