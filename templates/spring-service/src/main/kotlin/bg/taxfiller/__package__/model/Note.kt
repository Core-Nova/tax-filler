package bg.taxfiller.__package__.model

import java.time.Instant
import java.util.UUID

/** The template's example record: a short note a person keeps for themselves. Replace it with the service's own model. */
data class Note(
    val id: UUID,
    val ownerId: String,
    val label: String,
    val createdAt: Instant,
)
