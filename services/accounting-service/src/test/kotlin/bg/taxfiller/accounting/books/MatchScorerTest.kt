package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.LineRef
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.accounting.model.books.Partners
import bg.taxfiller.accounting.service.books.MatchScorer
import io.kotest.common.runBlocking
import io.kotest.matchers.collections.shouldBeSortedWith
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.comparables.shouldBeLessThanOrEqualTo
import io.kotest.matchers.ints.shouldBeInRange
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.checkAll
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** How open items are scored against a movement: a hint with reasons, never more than the movement or the item holds. */
class MatchScorerTest {
    private val day: LocalDate = LocalDate.of(2026, 3, 20)

    private fun movement(
        amount: String,
        reference: String? = null,
        name: String? = null,
    ) = BankMovement(
        accountId = UUID.randomUUID(),
        statementId = UUID.randomUUID(),
        position = 0,
        bookingDate = day,
        amount = BigDecimal(amount),
        currency = "EUR",
        counterpartyName = name,
        reference = reference,
    )

    private fun item(
        amount: BigDecimal,
        number: String? = null,
        partner: String? = null,
        date: LocalDate = day.minusMonths(3),
    ) = OpenItem(
        ref = LineRef(UUID.randomUUID(), 1),
        accountId = UUID.randomUUID(),
        accountCode = "411",
        partnerId = null,
        partnerName = partner,
        partnerKey = Partners.key(null, partner),
        documentNumber = number,
        date = date,
        dueOn = null,
        amount = amount,
        remaining = amount,
    )

    @Test
    fun `a score stays between 0 and 100, the best comes first and no part is over what is left`() =
        runBlocking<Unit> {
            checkAll(Arb.long(1L..1_000_000L), Arb.list(Arb.long(-1_000_000L..1_000_000L), 0..30)) { left, amounts ->
                val whole = BigDecimal.valueOf(left, 2)
                val items = amounts.filter { it != 0L }.map { item(BigDecimal.valueOf(it, 2), date = day) }
                val found = MatchScorer.suggest(movement(whole.toPlainString()), whole, items)
                found shouldBeSortedWith compareByDescending { it.score }
                found.forEach {
                    it.score shouldBeInRange 0..100
                    it.item.remaining.signum() shouldBe 1
                    it.amount shouldBeLessThanOrEqualTo minOf(whole, it.item.remaining)
                }
            }
        }

    @Test
    fun `a document number counts as a whole word, with or without its zeros`() {
        val hundred = BigDecimal("100.00")
        val open = item(hundred, number = "0000001001")
        MatchScorer.score(movement("100.00", "ф-ра 1001/10.03"), hundred, open).reasons shouldContainExactly
            listOf("amount_equal", "reference")
        MatchScorer.score(movement("100.00", "договор 910012"), hundred, open).reasons shouldNotContain "reference"
        MatchScorer.score(movement("100.00", "7"), hundred, item(hundred, number = "7")).reasons shouldNotContain "reference"
    }

    @Test
    fun `the form of a company is not its name`() {
        val hundred = BigDecimal("100.00")
        val named = MatchScorer.score(movement("100.00", name = "ПРИМЕР КЛИЕНТ"), hundred, item(hundred, partner = "Пример клиент ЕООД"))
        named.reasons shouldContainExactly listOf("amount_equal", "partner")
        val other = MatchScorer.score(movement("100.00", name = "ДРУГ ЕООД"), hundred, item(hundred, partner = "Пример ЕООД"))
        other.reasons shouldContainExactly listOf("amount_equal")
    }
}
