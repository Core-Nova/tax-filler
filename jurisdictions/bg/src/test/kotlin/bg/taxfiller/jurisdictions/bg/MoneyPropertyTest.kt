package bg.taxfiller.jurisdictions.bg

import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.comparables.shouldBeLessThanOrEqualTo
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.math.RoundingMode

/** TP07: property-based tests of [Money] (rounding to the form's two places and the whole-unit cut). Fixed seed. */
@OptIn(ExperimentalKotest::class)
class MoneyPropertyTest {
    private val config = PropTestConfig(seed = 20261218L, iterations = 2000)
    private val half = BigDecimal("0.005")

    /** Any amount of up to nine whole digits and up to six decimals, negative included. */
    private val amounts = Arb.long(-999_999_999_999_999L, 999_999_999_999_999L).map { BigDecimal.valueOf(it, 6) }

    @Test
    fun `round keeps two places, is within half a cent and is idempotent`() =
        runBlocking<Unit> {
            checkAll(config, amounts) { x ->
                val r = Money.round(x)
                r.scale() shouldBe Money.SCALE
                (r - x).abs() shouldBeLessThanOrEqualTo half
                Money.round(r) shouldBe r
            }
        }

    @Test
    fun `round is monotonic and sign symmetric away from the half cent`() =
        runBlocking<Unit> {
            checkAll(config, amounts, amounts) { a, b ->
                val (lo, hi) = if (a <= b) a to b else b to a
                Money.round(lo) shouldBeLessThanOrEqualTo Money.round(hi)
                Money.round(a.negate()) shouldBe Money.round(a).negate()
            }
        }

    @Test
    fun `wholeDown cuts toward zero, never by a whole unit or more, and is idempotent`() =
        runBlocking<Unit> {
            checkAll(config, amounts) { x ->
                val w = Money.wholeDown(x)
                w.scale() shouldBe Money.SCALE
                w.remainder(BigDecimal.ONE).signum() shouldBe 0
                w.abs() shouldBeLessThanOrEqualTo x.abs()
                (x.abs() - w.abs()) shouldBe x.abs().remainder(BigDecimal.ONE).setScale(6)
                Money.wholeDown(w) shouldBe w
            }
        }

    @Test
    fun `the sum of rounded parts is within half a cent per part of the rounded total`() =
        runBlocking<Unit> {
            checkAll(config, Arb.list(amounts, 1..12)) { parts ->
                val total = Money.round(parts.fold(BigDecimal.ZERO, BigDecimal::add))
                val ofRounded = parts.fold(BigDecimal.ZERO) { acc, p -> acc + Money.round(p) }
                (total - ofRounded).abs() shouldBeLessThanOrEqualTo half.multiply(BigDecimal(parts.size + 1))
            }
        }

    @Test
    fun `a whole number of cents is never changed by rounding`() =
        runBlocking<Unit> {
            checkAll(config, Arb.long(-10_000_000_000L, 10_000_000_000L)) { cents ->
                val exact = BigDecimal.valueOf(cents, 2)
                Money.round(exact) shouldBe exact
                Money.round(exact.setScale(6)) shouldBe exact
            }
        }

    @Test
    fun `percentOf and ratio stay close to the exact value and round to the cent half up`() =
        runBlocking<Unit> {
            checkAll(config, Arb.long(0, 99_999_999_999L), Arb.int(0..100), Arb.int(1..10_000)) { cents, pct, whole ->
                val base = BigDecimal.valueOf(cents, 2)
                val tax = Money.percentOf(base, BigDecimal(pct))
                tax.compareTo(base.multiply(BigDecimal(pct)).divide(BigDecimal(100))) shouldBe 0
                Money.round(tax) shouldBe tax.setScale(2, RoundingMode.HALF_UP)
                (Money.round(tax).signum() >= 0) shouldBe true
                val ratio = Money.ratio(base, BigDecimal(whole), BigDecimal(whole))
                Money.round(ratio) shouldBe base
            }
        }
}
