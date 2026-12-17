package bg.taxfiller.pdf

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class MoneyFormatTest {
    private val spaceComma = MoneyFormat(MoneyStyle(group = " ", decimal = ",", symbols = mapOf("EUR" to "€", "BGN" to "лв.")))

    @Test
    fun `money is only formatted, never rounded`() {
        spaceComma.format("1234.5", "EUR") shouldBe "1 234,50 €"
        spaceComma.format("0.00", "EUR") shouldBe "0,00 €"
        spaceComma.format("999", "BGN") shouldBe "999,00 лв."
        spaceComma.format("1000000.005", "EUR") shouldBe "1 000 000,005 €"
        spaceComma.format("-412.50", "EUR") shouldBe "-412,50 €"
        spaceComma.format("-1234567.89", "EUR") shouldBe "-1 234 567,89 €"
    }

    @Test
    fun `a value that is not a plain decimal is printed as it came, an unknown currency as its code`() {
        spaceComma.format("n/a", "EUR") shouldBe "n/a"
        spaceComma.format("1e3", "EUR") shouldBe "1e3"
        spaceComma.format("", "EUR") shouldBe ""
        spaceComma.format("10", "USD") shouldBe "10,00 USD"
        spaceComma.symbol("CHF") shouldBe "CHF"
    }

    @Test
    fun `another style puts the symbol first, with its own separators and decimals`() {
        val us = MoneyFormat(MoneyStyle(group = ",", decimal = ".", symbols = mapOf("USD" to "$"), symbolAfter = false))
        us.format("1234567.5", "USD") shouldBe "$ 1,234,567.50"
        val de = MoneyFormat(MoneyStyle(group = ".", decimal = ",", symbols = mapOf("EUR" to "€")))
        de.format("1234.5", "EUR") shouldBe "1.234,50 €"
        val whole = MoneyFormat(MoneyStyle(group = " ", decimal = ",", symbols = emptyMap(), minDecimals = 0))
        whole.format("1500", "HUF") shouldBe "1 500 HUF"
        whole.format("1500.5", "HUF") shouldBe "1 500,5 HUF"
    }
}
