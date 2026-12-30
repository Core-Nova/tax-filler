package bg.taxfiller.compliance.entity

import java.time.Instant
import java.util.UUID

/** A row of `aml_round`: which round of which file, closed when and by whom; its content is in `sealed_content`. */
data class AmlRoundRow(
    val id: UUID,
    val firmId: UUID,
    val amlFileId: UUID,
    val round: Int,
    val closedAt: Instant,
    val closedBy: String,
)
