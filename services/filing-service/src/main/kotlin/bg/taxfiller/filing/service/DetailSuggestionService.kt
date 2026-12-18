package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.ItemRepository
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Proposes details from what the person already confirmed in documents (the employee or recipient name and
 * personal number, a payout IBAN) so they do not type them twice. Nothing is stored until they save.
 */
@Service
class DetailSuggestionService(
    private val items: ItemRepository,
) {
    /** Null when no confirmed document carries any of these fields. */
    fun forCase(caseId: UUID): TaxpayerDetails? {
        val stored = items.forCase(caseId)
        val parts =
            firstText(stored, NAME_KEYS)
                ?.trim()
                ?.split(WHITESPACE)
                ?.filter { it.isNotEmpty() }
                .orEmpty()
        val suggestion =
            TaxpayerDetails(
                firstName = parts.takeIf { it.size >= 2 }?.first(),
                middleName = parts.takeIf { it.size >= 3 }?.subList(1, parts.size - 1)?.joinToString(" "),
                lastName = parts.takeIf { it.size >= 2 }?.last(),
                egn = firstText(stored, EGN_KEYS),
                iban = firstText(stored, IBAN_KEYS),
            )
        return suggestion.takeUnless { it.isEmpty }
    }

    private fun firstText(
        stored: List<Item>,
        keys: Set<String>,
    ): String? = stored.firstOrNull { it.key in keys && it.value is String }?.value as String?

    private companion object {
        val WHITESPACE = Regex("\\s+")
        val NAME_KEYS = setOf("employee_name", "recipient_name")
        val EGN_KEYS = setOf("employee_egn", "recipient_egn")
        val IBAN_KEYS = setOf("payout_iban", "iban")
    }
}
