package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerLine
import bg.taxfiller.practice.model.ConsumerMath
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.EarlyStart
import bg.taxfiller.practice.model.PriceBasis
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.ConsumerSettlement
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** The consumer's withdrawal arithmetic (V44): the period, VAT and what is owed per line. */
class ConsumerMathTest {
    private val sofia = ZoneId.of("Europe/Sofia")
    private val concluded = Instant.parse("2027-01-10T10:00:00Z")

    private fun contract(early: Boolean) =
        ConsumerContract(
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            concluded,
            ConsumerMath.periodEnd(concluded, 14, sofia),
            if (early) EarlyStart("1", "1") else null,
            concluded,
            if (early) concluded else null,
            null,
        )

    private fun line(
        basis: String,
        recurrence: String = "monthly",
        from: LocalDate? = null,
        to: LocalDate? = null,
        index: Int = 0,
    ) = ConsumerLine(
        index,
        "example",
        "Example",
        null,
        null,
        from,
        to,
        null,
        recurrence,
        null,
        basis,
        BigDecimal("100.00"),
        null,
        BigDecimal("100.00"),
        "EUR",
        null,
    )

    private fun payable(
        line: ConsumerLine,
        at: String,
        early: Boolean = true,
    ) = ConsumerSettlement.at(listOf(line), contract(early), Instant.parse(at), sofia).single().payable

    @Test
    fun `the period ends with the fourteenth day after the contract, in Sofia, also over a change of the clock`() {
        ConsumerMath.periodEnd(concluded, 14, sofia) shouldBe Instant.parse("2027-01-24T22:00:00Z")
        ConsumerMath.lastDay(Instant.parse("2027-01-24T22:00:00Z"), sofia) shouldBe LocalDate.of(2027, 1, 24)
        // late in the evening UTC it is already the next day in Sofia
        ConsumerMath.periodEnd(Instant.parse("2027-01-10T22:30:00Z"), 14, sofia) shouldBe Instant.parse("2027-01-25T22:00:00Z")
        ConsumerMath.periodEnd(Instant.parse("2027-03-20T10:00:00Z"), 14, sofia) shouldBe Instant.parse("2027-04-03T21:00:00Z")
    }

    @Test
    fun `VAT is added half up to cents, and not at all by a firm that charges none`() {
        ConsumerMath.gross(BigDecimal("180.00"), BigDecimal("20")) shouldBe BigDecimal("216.00")
        ConsumerMath.gross(BigDecimal("0.33"), BigDecimal("20")) shouldBe BigDecimal("0.40")
        ConsumerMath.gross(BigDecimal("180.00"), null) shouldBe BigDecimal("180.00")
        val terms = ConsumerTerms(14, 14, sofia, mapOf(2000 to BigDecimal("18"), 2010 to BigDecimal("20")))
        terms.vatRateOf(2009) shouldBe BigDecimal("18")
        terms.vatRateOf(2027) shouldBe BigDecimal("20")
        shouldThrow<IllegalStateException> { terms.vatRateOf(1990) }
    }

    @Test
    fun `without an early start nothing is owed`() {
        listOf(PriceBasis.BY_TIME, PriceBasis.BY_WORK, PriceBasis.METERED).forEach {
            payable(line(it), "2027-01-20T10:00:00Z", early = false) shouldBe BigDecimal("0.00")
        }
    }

    @Test
    fun `an early start whose work was held owes nothing either (V47)`() {
        val held = contract(true).copy(startedAt = null)
        ConsumerSettlement
            .at(listOf(line(PriceBasis.BY_TIME), line(PriceBasis.BY_WORK)), held, Instant.parse("2027-01-20T10:00:00Z"), sofia)
            .map { it.payable } shouldBe listOf(BigDecimal("0.00"), BigDecimal("0.00"))
    }

    @Test
    fun `a recurring service is owed for the time served of its first period`() {
        // 31 days from 10 January to 10 February: ten of them served
        payable(line(PriceBasis.BY_TIME), "2027-01-20T10:00:00Z") shouldBe BigDecimal("32.26")
        payable(line(PriceBasis.BY_TIME, "yearly"), "2027-01-20T10:00:00Z") shouldBe BigDecimal("2.74")
        payable(line(PriceBasis.BY_TIME, "quarterly"), "2027-01-20T10:00:00Z") shouldBe BigDecimal("11.12")
        payable(line(PriceBasis.BY_TIME, from = LocalDate.of(2027, 2, 1)), "2027-01-20T10:00:00Z") shouldBe BigDecimal("0.00")
        payable(line(PriceBasis.BY_TIME, to = LocalDate.of(2027, 1, 15)), "2027-01-20T10:00:00Z") shouldBe BigDecimal("100.00")
        payable(line(PriceBasis.BY_TIME), "2027-01-10T10:00:00Z") shouldBe BigDecimal("0.00")
    }

    @Test
    fun `a single piece of work waits for the firm's figure, a metered price needs none`() {
        val lines =
            ConsumerSettlement.at(
                listOf(line(PriceBasis.BY_WORK), line(PriceBasis.METERED, index = 1), line(PriceBasis.BY_TIME, index = 2)),
                contract(true),
                Instant.parse("2027-01-20T10:00:00Z"),
                sofia,
            )
        lines.map { it.payable } shouldBe listOf(null, null, BigDecimal("32.26"))
        ConsumerSettlement.complete(lines) shouldBe false
        val settled = ConsumerSettlement.performed(lines, mapOf(0 to BigDecimal("33.3")))
        settled[0].payable shouldBe BigDecimal("33.30")
        ConsumerSettlement.complete(settled) shouldBe true
        ConsumerSettlement.saysTheSame(settled, mapOf(0 to BigDecimal("33.30"))) shouldBe true
        ConsumerSettlement.saysTheSame(settled, mapOf(0 to BigDecimal("40"))) shouldBe false

        shouldThrow<ValidationFailedException> { ConsumerSettlement.performed(lines, emptyMap()) }
        shouldThrow<ValidationFailedException> { ConsumerSettlement.performed(lines, mapOf(0 to BigDecimal("101"))) }
        shouldThrow<ValidationFailedException> { ConsumerSettlement.performed(lines, mapOf(0 to BigDecimal.ONE, 2 to BigDecimal.ONE)) }
    }
}
