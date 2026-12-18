package bg.taxfiller.practice.service

import bg.taxfiller.practice.dto.ContactMatchItem
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.ContactMatches
import java.util.UUID

/**
 * Which client an inbound mail sender is (AF14), asked by conversation-service with its machine token (scope
 * `contacts:match`). The firm comes from the request, not a person's token: with `firm.practice` off for it the answer
 * is no match. Active contacts only, at most 10; ids only, never the address back. Nothing is logged.
 */
class ContactMatchService(
    private val transactions: FirmTransactions,
    private val matches: ContactMatches,
    private val flags: FeatureFlags,
) {
    fun match(
        firmId: UUID,
        email: String,
    ): List<ContactMatchItem> {
        if (!flags.enabled(FeatureFlags.PRACTICE, firmId.toString(), emptySet())) return emptyList()
        return transactions.inFirm(firmId) { matches.byEmail(firmId, email, LIMIT) }
    }

    private companion object {
        const val LIMIT = 10
    }
}
