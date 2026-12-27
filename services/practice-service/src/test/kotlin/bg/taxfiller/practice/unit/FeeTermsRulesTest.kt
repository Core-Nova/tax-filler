package bg.taxfiller.practice.unit

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.FeeTerms
import bg.taxfiller.practice.service.FeeTermsRules
import bg.taxfiller.practice.service.ProposalLetter
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

/** The wider fee units (TX04): which terms go with which unit, the totals, the renewal and what the client signs. */
class FeeTermsRulesTest {
    private val currencies = CurrencyCalendar(mapOf(2020 to "BGN", 2026 to "EUR"))
    private val on = FeeTermsRules({ _, _, _ -> true }, currencies)
    private val off = FeeTermsRules({ _, _, _ -> false }, currencies)
    private val caller = member(roles = arrayOf("partner"))
    private val day = LocalDate.of(2026, 3, 1)

    private fun terms(rest: String) = Json.obj("""{"fee":{"amount":"100.00","currency":"EUR"}$rest}""")

    private fun bands(vararg band: String) = ""","feeUnit":"per_document_band","documentBands":[${band.joinToString()}]"""

    private fun hash(rest: String) = ProposalLetter.contentHash(Json.obj("""{"title":"T","lines":[${terms(rest)}]}"""))

    private fun problem(
        rest: String,
        rules: FeeTermsRules = on,
        before: String? = null,
    ): String? =
        try {
            rules.check(caller, terms(rest), before?.let(::terms), day, "lines[0].")
            null
        } catch (failed: ValidationFailedException) {
            failed.problems().first().let { "${it.first} ${it.second}" }
        }

    @Test
    fun `a wider unit needs the flag, and a record that has it keeps it`() {
        problem(""","feeUnit":"per_employee"""", off) shouldBe "lines[0].feeUnit not_available"
        problem(""","feeUnit":"per_employee"""", off, ""","feeUnit":"per_employee"""") shouldBe null
        problem(""","feeUnit":"per_hour"""", off) shouldBe null
        problem("", off) shouldBe null
    }

    @Test
    fun `a percentage is above zero, at most one hundred, and only with its unit`() {
        problem(""","feeUnit":"percentage","percent":"2.5","percentOf":"the turnover"""") shouldBe null
        problem(""","feeUnit":"percentage","percent":"100"""") shouldBe null
        problem(""","feeUnit":"percentage"""") shouldBe "lines[0].percent required"
        problem(""","feeUnit":"percentage","percent":"0.00"""") shouldBe "lines[0].percent out_of_range"
        problem(""","feeUnit":"percentage","percent":"100.01"""") shouldBe "lines[0].percent out_of_range"
        problem(""","feeUnit":"per_return","percent":"2"""") shouldBe "lines[0].percent unexpected"
        problem(""","percentOf":"the turnover"""") shouldBe "lines[0].percentOf unexpected"
    }

    @Test
    fun `document bands rise, only the last is open, and they are in the currency of the year`() {
        val small = """{"upTo":50,"fee":{"amount":"100.00","currency":"EUR"}}"""
        val open = """{"fee":{"amount":"250.00","currency":"EUR"}}"""
        problem(bands(small, open)) shouldBe null
        problem(bands()) shouldBe "lines[0].documentBands required"
        problem(bands(open, small)) shouldBe "lines[0].documentBands[0].upTo required"
        problem(bands(small, small)) shouldBe "lines[0].documentBands[1].upTo not_ascending"
        problem(bands("""{"upTo":5,"fee":{"amount":"1.00","currency":"BGN"}}""")) shouldBe
            "lines[0].documentBands[0].fee.currency wrong_currency"
        problem(""","documentBands":[$small]""") shouldBe "lines[0].documentBands unexpected"
    }

    @Test
    fun `a minimum stands only beside a unit that depends on a quantity`() {
        val minimum = ""","minimumFee":{"amount":"80.00","currency":"EUR"}"""
        listOf("per_hour", "per_employee", "per_return").forEach { problem(""","feeUnit":"$it"$minimum""") shouldBe null }
        problem(""","feeUnit":"per_period"$minimum""") shouldBe "lines[0].minimumFee unexpected"
        problem(""","feeUnit":"per_hour","minimumFee":{"amount":"-1.00","currency":"EUR"}""") shouldBe
            "lines[0].minimumFee.amount out_of_range"
    }

    @Test
    fun `lines that depend on a quantity have no total`() {
        val node = Json.obj()
        FeeTerms.total(listOf(terms(""), terms(""","feeUnit":"per_document_band"""")), node)!!["amount"].asText() shouldBe "200.00"
        listOf("per_hour", "per_employee", "per_return", "percentage").forEach {
            FeeTerms.total(listOf(terms(""), terms(""","feeUnit":"$it"""")), node) shouldBe null
        }
    }

    @Test
    fun `a renewal keeps the unit and changes the bands and the minimum as the fee`() {
        val band = """{"upTo":50,"fee":{"amount":"100.00","currency":"EUR"}}"""
        val engagement =
            terms(""","feeUnit":"per_document_band","minimumFee":{"amount":"10.10","currency":"EUR"},"documentBands":[$band]""")
        val line = Json.obj()
        FeeTerms.renew(engagement, line, BigDecimal("5"))
        line["feeUnit"].asText() shouldBe "per_document_band"
        line["minimumFee"]["amount"].asText() shouldBe "10.61"
        line["documentBands"][0]["fee"]["amount"].asText() shouldBe "105.00"
        engagement["minimumFee"]["amount"].asText() shouldBe "10.10"
        Json.obj().also { FeeTerms.renew(terms(""","feeUnit":"per_hour""""), it, BigDecimal.TEN) }.has("feeUnit") shouldBe false
    }

    @Test
    fun `the terms are part of what the client signs, and a line without any signs as before`() {
        FeeTerms.signedText(terms("")).shouldBeEmpty()
        hash("") shouldBe "b034b99abfaed28b37b55ae7b737260b299ce977b70a59f4a68675abeb503cc9"
        hash(""","feeUnit":"percentage","percent":"2"""") shouldNotBe hash(""","feeUnit":"percentage","percent":"3"""")
        hash(""","feeUnit":"per_return"""") shouldNotBe hash("")
    }
}
