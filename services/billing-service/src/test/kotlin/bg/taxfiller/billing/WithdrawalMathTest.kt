package bg.taxfiller.billing

import bg.taxfiller.billing.model.WithdrawalMath
import bg.taxfiller.billing.model.WithdrawalTerms
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId

/** V14: the withdrawal period and the refund, as pure arithmetic (`[verify]` rules, see WithdrawalMath). */
class WithdrawalMathTest {
    private val terms = WithdrawalTerms(14, ZoneId.of("Europe/Sofia"), emptySet(), emptySet(), emptySet())

    @Test
    fun `the period ends at the end of the 14th day after the day the contract was made, Sofia time`() {
        val made = Instant.parse("2026-12-20T10:00:00Z")
        val end = WithdrawalMath.periodEnd(made, terms)
        end shouldBe Instant.parse("2027-01-03T22:00:00Z")
        WithdrawalMath.withinPeriod(Instant.parse("2027-01-03T21:59:59Z"), end) shouldBe true
        WithdrawalMath.withinPeriod(end, end) shouldBe false
    }

    @Test
    fun `a contract made late in the evening in Sofia counts from the Sofia day`() {
        // 22:30 UTC on 20 December is already 21 December in Sofia
        val end = WithdrawalMath.periodEnd(Instant.parse("2026-12-20T22:30:00Z"), terms)
        end shouldBe Instant.parse("2027-01-04T22:00:00Z")
    }

    @Test
    fun `without an early start the whole price comes back`() {
        val start = Instant.parse("2027-01-03T22:00:00Z")
        WithdrawalMath.refund(BigDecimal("30"), start, Instant.parse("2026-12-25T10:00:00Z"), 300) shouldBe BigDecimal("30.00")
    }

    @Test
    fun `after an early start the price less the part of the term served comes back, half up to cents`() {
        val start = Instant.parse("2026-12-20T10:00:00Z")
        WithdrawalMath.refund(BigDecimal("30.00"), start, start.plusSeconds(3 * 86_400), 300) shouldBe BigDecimal("29.70")
        // 1 day of 7: 10.00 / 7 = 1.4285... rounds to 1.43, so 8.57 comes back
        WithdrawalMath.refund(BigDecimal("10.00"), start, start.plusSeconds(86_400), 7) shouldBe BigDecimal("8.57")
        WithdrawalMath.refund(BigDecimal("10.00"), start, start.plusSeconds(40 * 86_400), 7) shouldBe BigDecimal("0.00")
    }
}
