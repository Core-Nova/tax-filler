package bg.taxfiller.billing

import bg.taxfiller.billing.model.PlanEndMath
import bg.taxfiller.billing.model.WithdrawalMath
import bg.taxfiller.billing.model.WithdrawalTerms
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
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

    @Test
    fun `ending a term early refunds the unused days, half up to the cent, never more than the price or less than nothing`() {
        val start = LocalDate.of(2026, 12, 20)
        val price = BigDecimal("30.00")
        PlanEndMath.termRefund(price, 300, start, start.minusDays(5)) shouldBe price
        PlanEndMath.termRefund(price, 300, start, start) shouldBe price
        PlanEndMath.termRefund(price, 300, start, start.plusDays(100)) shouldBe BigDecimal("20.00")
        PlanEndMath.termRefund(price, 300, start, start.plusDays(300)) shouldBe BigDecimal("0.00")
        PlanEndMath.termRefund(price, 300, start, start.plusDays(400)) shouldBe BigDecimal("0.00")
        // 0.05 x 1 of 2 days = 0.025 unused, rounds up in the person's favour
        PlanEndMath.termRefund(BigDecimal("0.05"), 2, start, start.plusDays(1)) shouldBe BigDecimal("0.03")
        PlanEndMath.oneReturnRefund(price, prepared = false) shouldBe price
        PlanEndMath.oneReturnRefund(price, prepared = true) shouldBe BigDecimal("0.00")
    }

    @Test
    fun `full performance ends the right only after an early start, from that instant on`() {
        val performed = Instant.parse("2026-12-27T10:00:00Z")
        WithdrawalMath.rightEnded(true, performed, performed.minusSeconds(1)) shouldBe false
        WithdrawalMath.rightEnded(true, performed, performed) shouldBe true
        WithdrawalMath.rightEnded(true, null, performed) shouldBe false
        WithdrawalMath.rightEnded(false, performed, performed.plusSeconds(86_400)) shouldBe false
    }

    @Test
    fun `refunds round half up to the cent`() {
        val start = Instant.parse("2026-12-20T10:00:00Z")
        // 0.05 x 1 of 2 days = 0.025 used, rounds up to 0.03, so 0.02 comes back
        WithdrawalMath.refund(BigDecimal("0.05"), start, start.plusSeconds(86_400), 2) shouldBe BigDecimal("0.02")
        // 0.05 x 1 of 3 days = 0.01666... used, rounds to 0.02, so 0.03 comes back
        WithdrawalMath.refund(BigDecimal("0.05"), start, start.plusSeconds(86_400), 3) shouldBe BigDecimal("0.03")
    }
}
