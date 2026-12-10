package bg.taxfiller.compliance.entity

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A row of `training_entry`. */
data class TrainingEntryRow(
    val id: UUID,
    val firmId: UUID,
    val memberId: UUID,
    val trainedOn: LocalDate,
    val topic: String,
    val hours: String?,
    val provider: String?,
    val createdBy: String,
    val createdAt: Instant,
)

/** A file a sweep found: its firm and id (the sweep binds the firm before it reads the file itself). */
data class SweptFile(
    val firmId: UUID,
    val id: UUID,
)
