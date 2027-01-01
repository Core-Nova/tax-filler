package bg.taxfiller.identity.unit

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder

/** Hashes stored before an upgrade of Spring Security or Bouncy Castle still let their owners in. */
class StoredPasswordHashTest {
    // the encoder of SecurityConfig.passwordEncoder
    private val encoder = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()

    @Test
    fun `a hash written with Spring Security 6_3_4 and Bouncy Castle 1_78_1 still verifies`() {
        encoder.matches(WORD, OLD_HASH) shouldBe true
        encoder.matches("$WORD ", OLD_HASH) shouldBe false
        encoder.upgradeEncoding(OLD_HASH) shouldBe false
    }

    @Test
    fun `new hashes keep the same algorithm and cost`() {
        encoder.encode(WORD) shouldStartWith PARAMETERS
    }

    private companion object {
        // made up for this test, no account has it
        const val WORD = "known-hash-check"
        const val PARAMETERS = "\$argon2id\$v=19\$m=16384,t=2,p=1\$"
        const val OLD_HASH = PARAMETERS + "HooWXs3B0xn+FBGXU3mRNg\$DjqYuKzwSxuWrqzUy68bnlfvxDyw8ovDBoZQNXqozJs"
    }
}
