package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.service.AesGcmSecretCipher
import bg.taxfiller.identity.service.TotpCodeChecker
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

class TotpTest {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890"; the RFC lists 8-digit codes, we use their last 6 digits
    private val rfcSecret = "12345678901234567890".toByteArray()

    @Test
    fun `codes match the RFC 6238 test vectors`() {
        mapOf(59L to "287082", 1111111109L to "081804", 1111111111L to "050471", 1234567890L to "005924", 2000000000L to "279037")
            .forEach { (seconds, expected) ->
                Totp.code(rfcSecret, Totp.stepAt(Instant.ofEpochSecond(seconds))) shouldBe expected
            }
    }

    @Test
    fun `base32 round-trips and matches the RFC 4648 vectors`() {
        Base32.encode("foobar".toByteArray()) shouldBe "MZXW6YTBOI"
        String(Base32.decode("MZXW6YTBOI")) shouldBe "foobar"
        val random = ByteArray(20) { (it * 37).toByte() }
        Base32.decode(Base32.encode(random)).toList() shouldBe random.toList()
    }

    @Test
    fun `the window accepts one step either side and nothing further`() {
        val clock = MutableClock(Instant.ofEpochSecond(1_700_000_010))
        val checker = TotpCodeChecker(clock)
        val step = Totp.stepAt(clock.instant())
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step)) shouldBe step
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step - 1)) shouldBe step - 1
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step + 1)) shouldBe step + 1
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step - 2)) shouldBe null
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step + 2)) shouldBe null
        // time passing moves the window
        clock.advance(Duration.ofSeconds(90))
        checker.matchingStep(rfcSecret, Totp.code(rfcSecret, step)) shouldBe null
    }

    @Test
    fun `secrets are encrypted with a random nonce and need the right key`() {
        val cipher = AesGcmSecretCipher("dev-test-key-one")
        val first = cipher.encrypt("JBSWY3DPEHPK3PXP")
        first shouldNotContain "JBSWY3DP"
        first shouldNotBe cipher.encrypt("JBSWY3DPEHPK3PXP")
        cipher.decrypt(first) shouldBe "JBSWY3DPEHPK3PXP"
        runCatching { AesGcmSecretCipher("dev-test-key-two").decrypt(first) }.isFailure shouldBe true
    }
}
