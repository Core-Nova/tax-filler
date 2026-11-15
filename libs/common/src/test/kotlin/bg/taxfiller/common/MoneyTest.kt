package bg.taxfiller.common

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.arbitrary.long
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class MoneyTest {
    private fun eur(v: String) = Money.of(v, Currency.EUR)

    @Test
    fun `currency follows the tax year`() {
        Currency.forTaxYear(2024) shouldBe Currency.BGN
        Currency.forTaxYear(2025) shouldBe Currency.BGN
        Currency.forTaxYear(2026) shouldBe Currency.EUR
        Money.forTaxYear("10", 2026).currency shouldBe Currency.EUR
    }

    @Test
    fun `arithmetic is exact and does not round`() {
        (eur("0.10") + eur("0.20")) shouldBe eur("0.30")
        eur("100").percent(BigDecimal("10")) shouldBe eur("10")
        eur("33.335").percent(BigDecimal("10")).amount.compareTo(BigDecimal("3.3335")) shouldBe 0
        eur("3.3335").rounded() shouldBe eur("3.33")
        eur("3.335").rounded() shouldBe eur("3.34")
    }

    @Test
    fun `different currencies cannot be combined or compared`() {
        shouldThrow<IllegalArgumentException> { eur("1") + Money.of("1", Currency.BGN) }
        shouldThrow<IllegalArgumentException> { eur("1") < Money.of("1", Currency.BGN) }
    }

    @Test
    fun `equality ignores trailing zeros`() {
        eur("1.50") shouldBe eur("1.5")
        eur("1.50").hashCode() shouldBe eur("1.5").hashCode()
    }

    @Test
    fun `fixed euro conversion uses the official rate`() {
        eur("100").toCurrency(Currency.BGN) shouldBe Money.of("195.583", Currency.BGN)
        Money.of("195.583", Currency.BGN).toCurrency(Currency.EUR).rounded() shouldBe eur("100")
    }

    @Test
    fun `floor at zero and min`() {
        eur("-5").floorAtZero() shouldBe eur("0")
        eur("5").floorAtZero() shouldBe eur("5")
        eur("5").min(eur("3")) shouldBe eur("3")
    }

    @Test
    fun `addition is commutative and subtraction undoes it`() =
        runBlocking<Unit> {
            checkAll(Arb.long(-1_000_000_00L..1_000_000_00L), Arb.long(-1_000_000_00L..1_000_000_00L)) { a, b ->
                val x = Money(BigDecimal.valueOf(a, 2), Currency.EUR)
                val y = Money(BigDecimal.valueOf(b, 2), Currency.EUR)
                (x + y) shouldBe (y + x)
                (x + y - y) shouldBe x
            }
        }

    @Test
    fun `splitting an amount in two never changes a percentage of the total`() =
        runBlocking<Unit> {
            checkAll(Arb.long(0L..1_000_000_00L), Arb.long(0L..1_000_000_00L)) { a, b ->
                val x = Money(BigDecimal.valueOf(a, 2), Currency.EUR)
                val y = Money(BigDecimal.valueOf(b, 2), Currency.EUR)
                val ten = BigDecimal("10")
                (x.percent(ten) + y.percent(ten)) shouldBe (x + y).percent(ten)
            }
        }
}
