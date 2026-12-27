package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.MatchSuggestion
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.accounting.model.books.Partners
import java.math.BigDecimal
import java.time.temporal.ChronoUnit
import kotlin.math.abs

/**
 * How well an open item fits a bank movement: 0 to 100 with the reasons, for a person to decide. The document number in the
 * reference and an equal amount say the most; a name or a date alone are only hints.
 */
object MatchScorer {
    private const val EQUAL = 45
    private const val PART = 10
    private const val REFERENCE = 30
    private const val PARTNER = 20
    private const val DATE = 5
    private const val NEAR_DAYS = 10
    private const val NUMBER_MIN = 3
    private const val WORD_MIN = 3
    private const val SHOWN_MAX = 20

    /** What a name says only about the form of a company. */
    private val FORMS = setOf("ЕООД", "ООД", "ЕАД", "АД", "ЕТ", "СД", "КД", "EOOD", "OOD", "EAD", "LTD", "GMBH", "LLC", "INC")

    /** The items [movement] may pay with what is [left] of it, best first. Money in pays what is owed to the company. */
    fun suggest(
        movement: BankMovement,
        left: BigDecimal,
        items: List<OpenItem>,
    ): List<MatchSuggestion> =
        items
            .filter { it.remaining.signum() == movement.inBooks.signum() }
            .map { score(movement, left, it) }
            .filter { it.score > PART }
            .sortedWith(compareByDescending<MatchSuggestion> { it.score }.thenBy { it.item.date }.thenBy { it.item.ref.lineNo })
            .take(SHOWN_MAX)

    /** The score of one item, whatever it is. */
    fun score(
        movement: BankMovement,
        left: BigDecimal,
        item: OpenItem,
    ): MatchSuggestion {
        val open = item.remaining.abs()
        val (points, reason) =
            when (left.compareTo(open)) {
                0 -> EQUAL to "amount_equal"
                -1 -> PART to "amount_part"
                else -> PART to "amount_more"
            }
        val found =
            listOf(
                Triple(true, points, reason),
                Triple(namesNumber(movement, item), REFERENCE, "reference"),
                Triple(namesPartner(movement, item), PARTNER, "partner"),
                Triple(nearDue(movement, item), DATE, "due_date"),
            ).filter { it.first }
        return MatchSuggestion(item, left.min(open), found.sumOf { it.second }, found.map { it.third })
    }

    private fun namesNumber(
        movement: BankMovement,
        item: OpenItem,
    ): Boolean {
        val number = Partners.normalised(item.documentNumber.orEmpty()).trimStart('0')
        if (number.length < NUMBER_MIN) return false
        return words(movement.reference).any { it.trimStart('0') == number }
    }

    private fun namesPartner(
        movement: BankMovement,
        item: OpenItem,
    ): Boolean {
        val partner = names(item.partnerName)
        val payer = names(movement.counterpartyName)
        return partner.isNotEmpty() && payer.isNotEmpty() && (payer.containsAll(partner) || partner.containsAll(payer))
    }

    private fun names(text: String?) = words(text).filter { it.length >= WORD_MIN && it !in FORMS }.toSet()

    private fun words(text: String?) =
        text
            .orEmpty()
            .uppercase()
            .split(NOT_WORD)
            .filter { it.isNotEmpty() }

    private fun nearDue(
        movement: BankMovement,
        item: OpenItem,
    ) = abs(ChronoUnit.DAYS.between(item.dueOn ?: item.date, movement.bookingDate)) <= NEAR_DAYS

    private val NOT_WORD = Regex("[^\\p{L}\\p{N}]+")
}
