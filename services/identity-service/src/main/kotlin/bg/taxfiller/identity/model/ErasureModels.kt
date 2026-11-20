package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/** Who asks to delete an account: the token's subject, and whether the token was a delegate's (has `act`). */
data class DeletionRequester(
    val userId: UUID,
    val delegated: Boolean,
)

/** One expected service and when it confirmed the erasure (null while it has not). */
data class ServiceErasure(
    val service: String,
    val confirmedAt: Instant?,
)

/** How far the erasure of a deleted account has got. */
data class ErasureStatus(
    val userId: UUID,
    val deletedAt: Instant,
    val services: List<ServiceErasure>,
) {
    val complete: Boolean get() = services.all { it.confirmedAt != null }
}
