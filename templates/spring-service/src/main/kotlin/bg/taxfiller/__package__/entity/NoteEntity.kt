package bg.taxfiller.__package__.entity

import java.time.Instant
import java.util.UUID

/** A row of `note` (V1 migration). Stays between the repository and the service. */
data class NoteEntity(
    val id: UUID,
    val ownerId: String,
    val label: String,
    val createdAt: Instant,
)
