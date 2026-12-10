package bg.taxfiller.compliance.model

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * One entry of the staff AML training log: [memberId] (an account id) took a training on [trainedOn]. [hours] is the
 * decimal text as sent (`2.0`). Entries are never edited; a wrong one is deleted by a partner and logged again.
 */
data class TrainingEntry(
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

/** A new entry as the caller sends it. */
data class NewTrainingEntry(
    val memberId: UUID,
    val trainedOn: LocalDate,
    val topic: String,
    val hours: String?,
    val provider: String?,
)

/** The list filters of the training log: one member, one calendar year. */
data class TrainingFilter(
    val memberId: UUID? = null,
    val year: Int? = null,
)

data class TrainingPageView(
    val items: List<TrainingEntry>,
    val nextCursor: String?,
)

/** The training log's names in history lines, the decision function and `@Requires`. */
object TrainingLog {
    const val TYPE = "training_entry"
    const val MIN_YEAR = 2000
    const val MAX_YEAR = 2100
}
