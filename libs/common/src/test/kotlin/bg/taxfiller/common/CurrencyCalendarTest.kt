package bg.taxfiller.common

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** CY06: the currency of a year comes from configuration written from the packs, not from code. */
class CurrencyCalendarTest {
    private val bulgaria = CurrencyCalendar(mapOf(2026 to "EUR", 1999 to "BGN"))

    @Test
    fun `each year takes the currency of the last entry that started on or before it`() {
        bulgaria.currencyOf(2024) shouldBe "BGN"
        bulgaria.currencyOf(2025) shouldBe "BGN"
        bulgaria.currencyOf(2026) shouldBe "EUR"
        bulgaria.currencyOf(2040) shouldBe "EUR"
    }

    @Test
    fun `a year before the first entry has no currency`() {
        bulgaria.currencyOf(1998) shouldBe null
    }

    @Test
    fun `a single currency serves every year from its start`() {
        CurrencyCalendar(mapOf(2000 to "USD")).currencyOf(2031) shouldBe "USD"
    }

    @Test
    fun `an empty calendar or a code that is not ISO 4217 is refused`() {
        shouldThrow<IllegalArgumentException> { CurrencyCalendar(emptyMap()) }
        shouldThrow<IllegalArgumentException> { CurrencyCalendar(mapOf(2026 to "euro")) }
    }
}
