package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/** One row of accountant_profile (V16), plus the account's address when read for the staff queue. */
data class AccountantProfileEntity(
    val userId: UUID,
    val displayName: String,
    val registrationNumber: String?,
    val status: String,
    val submittedAt: Instant,
    val decidedBy: UUID?,
    val decidedAt: Instant?,
    val decisionReason: String?,
    val email: String? = null,
)
