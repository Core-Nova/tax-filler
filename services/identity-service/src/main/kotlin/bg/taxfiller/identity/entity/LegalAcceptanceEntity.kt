package bg.taxfiller.identity.entity

import java.time.Instant
import java.util.UUID

/**
 * One row of `legal_acceptance` (V46): [acceptedBy] accepted [document] at [version], for the firm [firmId] or, when it is
 * null, for themselves as an individual accountant. Append-only; the newest row of a document wins.
 */
data class LegalAcceptanceEntity(
    val firmId: UUID?,
    val acceptedBy: UUID,
    val document: String,
    val version: String,
    val acceptedAt: Instant,
)
