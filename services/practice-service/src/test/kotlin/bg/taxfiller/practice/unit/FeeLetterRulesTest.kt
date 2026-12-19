package bg.taxfiller.practice.unit

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.FeeLetterRules
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** AF36: what the fee-change letter says and the notice rule, on a fixed day. Made-up service keys and ids only. */
class FeeLetterRulesTest {
    private val currencies = CurrencyCalendar(mapOf(2020 to "BGN", 2026 to "EUR"))
    private val today = LocalDate.parse("2025-06-10")
    private val entity = "00000000-0000-0000-0000-0000000000e1"

    private fun line(
        service: String,
        from: String,
        previous: String,
        fee: String,
        currency: String,
    ) = """{"serviceKey":"$service","entityId":"$entity","from":"$from","to":"${from.take(4)}-12-31",
        "previousFee":{"amount":"$previous","currency":"$currency"},"fee":{"amount":"$fee","currency":"$currency"}}"""

    private fun proposal(vararg lines: String) = Json.obj("""{"lines":[${lines.joinToString(",")}]}""")

    @Test
    fun `each changed line is stated in the currency of its year, unchanged and plain lines are left out`() {
        val data =
            proposal(
                line("vat_monthly", "2025-07-01", "100.00", "103.50", "BGN"),
                line("annual_accounts", "2027-01-01", "600.50", "621.52", "EUR"),
                line("payroll", "2027-01-01", "50.00", "50.00", "EUR"),
                """{"serviceKey":"advice","from":"2027-01-01","fee":{"amount":"10.00","currency":"EUR"}}""",
            )
        val lines = FeeLetterRules.lines(data, today, 14, currencies)
        lines.map { it.serviceKey } shouldBe listOf("vat_monthly", "annual_accounts")
        lines.map { it.newFee.currency } shouldBe listOf("BGN", "EUR")
        lines.map { it.previousFee.amount to it.newFee.amount } shouldBe listOf("100.00" to "103.50", "600.50" to "621.52")
        lines[0].effectiveFrom shouldBe LocalDate.parse("2025-07-01")
        lines[0].periodTo shouldBe LocalDate.parse("2025-12-31")
        lines[0].entityId shouldBe entity
    }

    @Test
    fun `a fee may apply from today plus the notice period but not a day earlier`() {
        FeeLetterRules.lines(proposal(line("vat_monthly", "2025-06-24", "100.00", "110.00", "BGN")), today, 14, currencies).size shouldBe 1
        val refused =
            shouldThrow<ValidationFailedException> {
                FeeLetterRules.lines(proposal(line("vat_monthly", "2025-06-23", "100.00", "110.00", "BGN")), today, 14, currencies)
            }
        refused.problems() shouldBe listOf("lines[0].from" to "notice_period")
    }

    @Test
    fun `a fee in the wrong currency for its year, or another currency than before, is refused with every problem named`() {
        val data =
            proposal(
                line("vat_monthly", "2027-01-01", "100.00", "110.00", "BGN"),
                line(
                    "payroll",
                    "2027-01-01",
                    "100.00",
                    "110.00",
                    "EUR",
                ).replace(""""amount":"100.00","currency":"EUR"""", """"amount":"100.00","currency":"BGN""""),
            )
        val refused = shouldThrow<ValidationFailedException> { FeeLetterRules.lines(data, today, 14, currencies) }
        refused.problems() shouldBe
            listOf("lines[0].fee.currency" to "wrong_currency", "lines[1].previousFee.currency" to "currency_mismatch")
    }

    @Test
    fun `no changed line means no letter`() {
        FeeLetterRules.lines(proposal(line("payroll", "2027-01-01", "50.00", "50.00", "EUR")), today, 14, currencies) shouldBe emptyList()
    }
}
