package bg.taxfiller.identity.unit

import bg.taxfiller.identity.model.AccountTier
import bg.taxfiller.identity.model.OneTimeTokens
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test

/** TP04b: one-time link tokens and the account tier's reading of a code. */
class OneTimeTokensTest {
    @Test
    fun `a token is 32 random bytes in URL-safe text without padding`() {
        val token = OneTimeTokens.generate()
        token.length shouldBe 43
        Regex("[A-Za-z0-9_-]{43}").matches(token) shouldBe true
        OneTimeTokens.generate() shouldNotBe token
    }

    @Test
    fun `the stored value is the SHA-256 in lower-case hex`() {
        OneTimeTokens.hash("abc") shouldBe "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        OneTimeTokens.hash("abc") shouldBe OneTimeTokens.hash("abc")
        OneTimeTokens.hash("abd") shouldNotBe OneTimeTokens.hash("abc")
    }

    @Test
    fun `an unknown or missing tier reads as personal`() {
        AccountTier.of("accountant") shouldBe AccountTier.ACCOUNTANT
        AccountTier.of("personal") shouldBe AccountTier.PERSONAL
        AccountTier.of("ACCOUNTANT") shouldBe AccountTier.PERSONAL
        AccountTier.of("partner") shouldBe AccountTier.PERSONAL
        AccountTier.of(null) shouldBe AccountTier.PERSONAL
    }
}
