package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** V17: an account unused long enough to be warned: its id, verified address (to deliver; never logged) and last activity. */
data class InactiveAccountEntity(
    val userId: UUID,
    val email: String,
    val lastActivity: Instant,
) {
    override fun toString(): String = "InactiveAccountEntity(userId=$userId)"
}
