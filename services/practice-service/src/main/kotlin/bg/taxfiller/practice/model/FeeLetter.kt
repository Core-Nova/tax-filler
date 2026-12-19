package bg.taxfiller.practice.model

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A decimal amount as the proposal stores it (a string, never a double) in the currency of its year. */
data class FeeLetterMoney(
    val amount: String,
    val currency: String,
)

/** One line of a fee-change letter: the service, the entity, the period, the old and the new fee and the day the new fee applies from. */
data class FeeLetterLine(
    val serviceKey: String,
    val entityId: String?,
    val periodFrom: LocalDate,
    val periodTo: LocalDate?,
    val previousFee: FeeLetterMoney,
    val newFee: FeeLetterMoney,
    val effectiveFrom: LocalDate,
)

/**
 * The letter that tells a client what a percent fee change did to a renewal proposal (AF36): `draft` while the firm
 * edits the proposal, `sent` (read-only for good) from the moment the proposal goes out. At most one draft per proposal.
 */
data class FeeLetter(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val proposalId: UUID,
    val status: String,
    val lines: List<FeeLetterLine>,
    val createdAt: Instant,
    val updatedAt: Instant,
    val sentAt: Instant?,
) {
    companion object {
        const val DRAFT = "draft"
        const val SENT = "sent"
    }
}
