package bg.taxfiller.jurisdictions.bg

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** [Money.wholeDown] is the form's cut to whole units (Part IV rows 11 and 12), not rounding to the nearest. */
class MoneyTest {
    private fun down(value: String) = Money.wholeDown(BigDecimal(value)).toPlainString()

    @Test
    fun `the form example cuts 1000_31 and 1000_95 to 1000`() {
        down("1000.31") shouldBe "1000.00"
        down("1000.95") shouldBe "1000.00"
    }

    @Test
    fun `less than one unit becomes zero and whole units stay`() {
        down("0.99") shouldBe "0.00"
        down("0.01") shouldBe "0.00"
        down("1000.00") shouldBe "1000.00"
        down("1") shouldBe "1.00"
    }

    @Test
    fun `it never rounds half up, even above two places`() {
        down("1000.999") shouldBe "1000.00"
        Money.round(BigDecimal("1000.995")).toPlainString() shouldBe "1001.00"
    }

    @Test
    fun `a negative amount is cut toward zero and keeps two places`() {
        down("-1000.95") shouldBe "-1000.00"
        down("-0.99") shouldBe "0.00"
        Money.wholeDown(BigDecimal("12.7")).scale() shouldBe 2
    }
}
