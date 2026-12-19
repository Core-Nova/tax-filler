package bg.taxfiller.validation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class IbanTest {
    @Test
    fun `iban validates the published examples of any country`() {
        // test-quality: synthetic the IBAN registry's published example, a test vector
        Iban.isValid("BG80BNBG96611020345678") shouldBe true
        Iban.isValid("bg80 bnbg 9661 1020 3456 78") shouldBe true
        // test-quality: synthetic the IBAN registry's published example, a test vector
        Iban.isValid("GB82WEST12345698765432") shouldBe true
        // test-quality: synthetic the IBAN registry's published example, a test vector
        Iban.isValid("DE89370400440532013000") shouldBe true
        Iban.isValid("BG81BNBG96611020345678") shouldBe false
        Iban.isValid("BG80") shouldBe false
        Iban.isValid("1280BNBG96611020345678") shouldBe false
    }

    @Test
    fun `normalise removes spaces and upper-cases`() {
        // test-quality: synthetic the IBAN registry's published example, a test vector
        Iban.normalise("gb82 west 1234 5698 7654 32") shouldBe "GB82WEST12345698765432"
    }

    @Test
    fun `check digits make any account number valid`() {
        Iban.checkDigits("GB", "WEST12345698765432") shouldBe "82"
        Iban.checkDigits("BG", "BNBG96611020345678") shouldBe "80"
        for (n in 0 until 200) {
            val bban = "TEST" + "%014d".format(n * 7_919L)
            Iban.isValid("XT" + Iban.checkDigits("XT", bban) + bban) shouldBe true
        }
    }
}
