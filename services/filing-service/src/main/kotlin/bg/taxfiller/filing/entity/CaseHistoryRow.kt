package bg.taxfiller.filing.entity

import bg.taxfiller.filing.crypto.EncryptedValue
import java.time.Instant
import java.util.UUID

/** A row of `case_history`; the old and new values are still sealed here. [seq] is assigned on insert and ignored when given. */
data class CaseHistoryRow(
    val id: UUID,
    val caseId: UUID,
    val seq: Int,
    val kind: String,
    val subject: String?,
    val actorId: UUID,
    val caseVersion: Int?,
    val occurredAt: Instant,
    val old: EncryptedValue?,
    val new: EncryptedValue?,
    /** `owner`, `delegate`, `staff` or `system` (PV19); null for rows written before. */
    val actorRole: String? = null,
)
