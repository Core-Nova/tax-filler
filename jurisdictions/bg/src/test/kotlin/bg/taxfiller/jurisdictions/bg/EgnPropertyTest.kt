package bg.taxfiller.jurisdictions.bg

import io.kotest.common.ExperimentalKotest
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.PropTestConfig
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.YearMonth

/**
 * TP07: property-based tests of the ЕГН rules. Synthetic numbers only, built here from a random date, region and sex
 * digit; the seed is fixed so a run is reproducible.
 */
@OptIn(ExperimentalKotest::class)
class EgnPropertyTest {
    private val config = PropTestConfig(seed = 20261218L, iterations = 2000)
    private val first = LocalDate.of(1800, 1, 1).toEpochDay().toInt()
    private val last = LocalDate.of(2099, 12, 31).toEpochDay().toInt()

    private data class Sample(
        val date: LocalDate,
        val tail: Int,
    ) {
        /** Region (two digits) and sex digit, 0 to 999 as the last three digits before the check digit. */
        val nine: String = prefix(date, tail)
        val egn: String = nine + Egn.checkDigit(nine)
    }

    private val samples = Arb.int(first..last).map { Sample(LocalDate.ofEpochDay(it.toLong()), Math.floorMod(it, 1000)) }

    @Test
    fun `a generated number of any century validates and decodes to its date and sex`() =
        runBlocking<Unit> {
            checkAll(config, samples) { s ->
                Egn.isValid(s.egn) shouldBe true
                Egn.birthDate(s.egn) shouldBe s.date
                Egn.isMale(s.egn) shouldBe (s.egn[8].digitToInt() % 2 == 0)
            }
        }

    @Test
    fun `the century is read from the month offset`() =
        runBlocking<Unit> {
            checkAll(config, samples) { s ->
                val offset = s.egn.substring(2, 4).toInt() - s.date.monthValue
                offset shouldBe (
                    if (s.date.year < 1900) {
                        20
                    } else if (s.date.year < 2000) {
                        0
                    } else {
                        40
                    }
                )
            }
        }

    @Test
    fun `a changed check digit is always rejected`() =
        runBlocking<Unit> {
            checkAll(config, samples, Arb.int(1..9)) { s, delta ->
                val wrong = (s.egn[9].digitToInt() + delta) % 10
                Egn.isValid(s.nine + wrong) shouldBe false
            }
        }

    /**
     * A changed digit among the first nine moves the weighted sum by a multiple of the weight that is never 0 mod 11, so
     * the remainder changes. The check digit still collides in exactly one case: the remainders 0 and 10 both give the
     * digit 0 (a known weakness of the rule, not a bug). Any other changed number must be rejected.
     */
    @Test
    fun `a single changed digit is rejected unless the remainders 0 and 10 collide`() =
        runBlocking<Unit> {
            checkAll(config, samples, Arb.int(0..8), Arb.int(1..9)) { s, pos, delta ->
                val changed = s.egn.replaceRange(pos, pos + 1, ((s.egn[pos].digitToInt() + delta) % 10).toString())
                if (Egn.isValid(changed)) {
                    remainder(s.nine) % 10 shouldBe 0
                    remainder(changed.substring(0, 9)) % 10 shouldBe 0
                }
            }
        }

    @Test
    fun `a swap of two different neighbours among the first nine is rejected unless the remainders 0 and 10 collide`() =
        runBlocking<Unit> {
            checkAll(config, samples, Arb.int(0..7)) { s, pos ->
                val swapped = s.egn.substring(0, pos) + s.egn[pos + 1] + s.egn[pos] + s.egn.substring(pos + 2)
                if (swapped != s.egn && Egn.isValid(swapped)) {
                    remainder(s.nine) % 10 shouldBe 0
                    remainder(swapped.substring(0, 9)) % 10 shouldBe 0
                }
            }
        }

    @Test
    fun `an impossible date is rejected even with a correct check digit`() =
        runBlocking<Unit> {
            checkAll(config, Arb.int(0..99), Arb.int(0..99), Arb.int(0..99), Arb.int(0..999)) { yy, mm, dd, tail ->
                val nine = "%02d%02d%02d%03d".format(yy, mm, dd, tail)
                val egn = nine + Egn.checkDigit(nine)
                val monthOk = mm in 1..12 || mm in 21..32 || mm in 41..52
                val year =
                    if (mm in 41..52) {
                        2000 + yy
                    } else if (mm in 21..32) {
                        1800 + yy
                    } else {
                        1900 + yy
                    }
                val month = mm % 20
                val days = if (monthOk) YearMonth.of(year, month).lengthOfMonth() else 0
                val dateOk = dd in 1..days
                Egn.isValid(egn) shouldBe dateOk
            }
        }

    @Test
    fun `29 February needs a leap year in every century`() =
        runBlocking<Unit> {
            checkAll(config, Arb.int(1800..2099), Arb.int(0..999)) { year, tail ->
                val egn = Sample(LocalDate.of(year, 3, 1), tail).egn
                // the month code of March minus one is the month code of February in the same century
                val nine = egn.substring(0, 2) + "%02d".format(egn.substring(2, 4).toInt() - 1) + "29" + "%03d".format(tail)
                Egn.isValid(nine + Egn.checkDigit(nine)) shouldBe java.time.Year.isLeap(year.toLong())
            }
        }

    @Test
    fun `a value that is not ten digits is rejected`() =
        runBlocking<Unit> {
            checkAll(config, samples, Arb.int(0..2)) { s, how ->
                val bad =
                    when (how) {
                        0 -> s.egn.dropLast(1)
                        1 -> s.egn + "0"
                        else -> s.egn.replaceRange(3, 4, "x")
                    }
                Egn.isValid(bad) shouldBe false
            }
        }

    private fun remainder(firstNine: String): Int = (0 until 9).sumOf { firstNine[it].digitToInt() * WEIGHTS[it] } % 11

    private companion object {
        val WEIGHTS = intArrayOf(2, 4, 8, 5, 10, 9, 7, 3, 6)

        fun prefix(
            date: LocalDate,
            tail: Int,
        ): String {
            val offset =
                if (date.year < 1900) {
                    20
                } else if (date.year < 2000) {
                    0
                } else {
                    40
                }
            return "%02d%02d%02d%03d".format(date.year % 100, date.monthValue + offset, date.dayOfMonth, tail)
        }
    }
}
