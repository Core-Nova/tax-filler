package bg.taxfiller.accounting.vat

import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.service.RecordKindCatalogue
import bg.taxfiller.accounting.service.vat.EntryRules
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.string
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** What is stored of an entry is what was typed: no amount is ever rounded, and keys for twins ignore only the writing. */
class EntryRulesTest {
    private fun entry(
        amount: BigDecimal = BigDecimal.ONE,
        number: String = "1",
        partner: String? = null,
    ) = EntryFields(
        ledger = Ledger.SALES,
        documentType = "01",
        documentNumber = number,
        partnerId = partner,
        amounts = mapOf("11" to amount),
    )

    @Test
    fun `an amount of up to twelve digits and two places keeps its value`() =
        runBlocking<Unit> {
            checkAll(Arb.long(-99_999_999_999_999..99_999_999_999_999)) { cents ->
                val amount = BigDecimal.valueOf(cents, 2)
                val stored = EntryRules.checked(entry(amount.stripTrailingZeros())).amounts.getValue("11")
                stored shouldBe amount
            }
        }

    @Test
    fun `an amount with more places than two is refused, never rounded`() =
        runBlocking<Unit> {
            checkAll(Arb.int(1..9), Arb.int(3..8)) { digit, places ->
                val amount = BigDecimal.TEN.add(BigDecimal.valueOf(digit.toLong(), places))
                shouldThrow<ValidationFailedException> { EntryRules.checked(entry(amount)) }
            }
        }

    @Test
    fun `leading zeros and spaces do not hide a twin`() =
        runBlocking<Unit> {
            checkAll(Arb.long(1L..9_999_999_999L), Arb.int(0..5).map { "0".repeat(it) }) { number, zeros ->
                entry(number = "$zeros$number ").numberKey shouldBe entry(number = "$number").numberKey
            }
        }

    @Test
    fun `storing twice changes nothing`() =
        runBlocking<Unit> {
            checkAll(Arb.string(0..40), Arb.string(0..20)) { number, partner ->
                val once = EntryRules.checked(entry(number = number, partner = partner))
                EntryRules.checked(once) shouldBe once
            }
        }

    @Test
    fun `only a close or a filing leaves a month closed, and nothing leaves it but a reopening`() {
        val month =
            RecordKindCatalogue()
                .lifecycles(payroll = false, books = false, corporate = false)
                .first { it.type == RecordTypes.VAT_PERIOD }
        val closed = setOf("closed", "filed")
        month.transitions.filter { move -> move.from.any { it in closed } && move.to !in closed }.map { it.key } shouldBe listOf("reopen")
    }
}
