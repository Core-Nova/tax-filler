package bg.taxfiller.submission.entity

import java.time.Instant
import java.util.UUID

/** One row of `preparation`. [snapshot] is the JSONB column read as text. */
data class PreparationEntity(
    val id: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val taxYear: Int,
    val currency: String,
    val rulePackVersion: String,
    val taxpayerSub: UUID,
    val preparedBy: UUID,
    val idempotencyKey: String?,
    val snapshot: String,
    val snapshotSha256: String,
    val createdAt: Instant,
    val rulePackChecksum: String? = null,
)
