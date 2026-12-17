package bg.taxfiller.filing.crypto

import bg.taxfiller.filing.config.CryptoConfig
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID

class FieldCipherTest {
    private val egn = Synthetic(11).egn()
    private val caseId = UUID.randomUUID()

    private fun key(): String = Base64.getEncoder().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })

    private fun cipher(
        keys: String,
        active: String = "",
    ) = AesGcmFieldCipher(EnvKeyProvider(keys, active))

    @Test
    fun `a value survives the round trip and each seal differs`() {
        val c = cipher("k1:${key()}")
        val first = c.encrypt(egn, caseId, "egn_enc")
        val second = c.encrypt(egn, caseId, "egn_enc")
        c.decrypt(first, caseId, "egn_enc") shouldBe egn
        first.keyId shouldBe "k1"
        first.payload shouldNotBe second.payload
        first.payload shouldNotContain egn
        // the IV is 12 bytes, the tag 16
        Base64.getDecoder().decode(first.payload).size shouldBe 12 + egn.length + 16
    }

    @Test
    fun `text outside ASCII round trips`() {
        val c = cipher("k1:${key()}")
        val address = "гр. София, ул. „Примерна“ 1, ет. 2"
        c.decrypt(c.encrypt(address, caseId, "address_enc"), caseId, "address_enc") shouldBe address
    }

    @Test
    fun `an unknown key id is refused`() {
        val c = cipher("k1:${key()}")
        val sealed = c.encrypt(egn, caseId, "egn_enc")
        val e = shouldThrow<FieldCipherException> { c.decrypt(sealed.copy(keyId = "other"), caseId, "egn_enc") }
        e.message!! shouldContain "other"
        e.message!! shouldNotContain egn
    }

    @Test
    fun `a changed ciphertext is refused`() {
        val c = cipher("k1:${key()}")
        val sealed = c.encrypt(egn, caseId, "egn_enc")
        val raw = Base64.getDecoder().decode(sealed.payload)
        raw[raw.size / 2] = (raw[raw.size / 2].toInt() xor 1).toByte()
        shouldThrow<FieldCipherException> {
            c.decrypt(sealed.copy(payload = Base64.getEncoder().encodeToString(raw)), caseId, "egn_enc")
        }
        shouldThrow<FieldCipherException> { c.decrypt(sealed.copy(payload = "not base64 !"), caseId, "egn_enc") }
        shouldThrow<FieldCipherException> { c.decrypt(sealed.copy(payload = "AAAA"), caseId, "egn_enc") }
    }

    @Test
    fun `a value cannot be moved to another case or column`() {
        val c = cipher("k1:${key()}")
        val sealed = c.encrypt(egn, caseId, "egn_enc")
        shouldThrow<FieldCipherException> { c.decrypt(sealed, UUID.randomUUID(), "egn_enc") }
        shouldThrow<FieldCipherException> { c.decrypt(sealed, caseId, "iban_enc") }
    }

    @Test
    fun `after a rotation old values open by their key id and new values use the active key`() {
        val k1 = key()
        val k2 = key()
        val before = cipher("k1:$k1").encrypt(egn, caseId, "egn_enc")
        val rotated = cipher("k1:$k1,k2:$k2", active = "k2")
        rotated.decrypt(before, caseId, "egn_enc") shouldBe egn
        val after = rotated.encrypt(egn, caseId, "egn_enc")
        after.keyId shouldBe "k2"
        rotated.decrypt(after, caseId, "egn_enc") shouldBe egn
        // a deployment that dropped k1 can no longer open the old value
        shouldThrow<FieldCipherException> { cipher("k2:$k2").decrypt(before, caseId, "egn_enc") }
    }

    @Test
    fun `key configuration mistakes stop the start`() {
        shouldThrow<IllegalStateException> { EnvKeyProvider("k1:${Base64.getEncoder().encodeToString(ByteArray(16))}", "") }
        shouldThrow<IllegalStateException> { EnvKeyProvider("k1:${key()}", "k2") }
        shouldThrow<IllegalStateException> { EnvKeyProvider("k1:${key()},k1:${key()}", "") }
        shouldThrow<IllegalStateException> { EnvKeyProvider("k1:***", "") }
        shouldThrow<IllegalStateException> { EnvKeyProvider("bad id:${key()}", "") }
    }

    @Test
    fun `the development key is used only without configured keys and never behind https`() {
        KeyProviders.create("", "", "http://localhost:8081") shouldBe DevelopmentKeyProvider
        val e = shouldThrow<IllegalStateException> { KeyProviders.create("", "", "https://id.example") }
        e.message!! shouldContain "FILING_FIELD_KEYS must be set"
        KeyProviders.create("k1:${key()}", "", "https://id.example").activeKeyId shouldBe "k1"
    }

    @Test
    fun `the service refuses to start with the development key behind an https issuer`() {
        val runner = ApplicationContextRunner().withUserConfiguration(CryptoConfig::class.java)

        runner.withPropertyValues("taxfiller.security.issuer=https://id.example").run { context ->
            val failure = context.startupFailure
            failure shouldNotBe null
            generateSequence(failure) { it.cause }.last().message!! shouldContain "FILING_FIELD_KEYS must be set"
        }
        runner.withPropertyValues("taxfiller.security.issuer=http://localhost:8081").run { context ->
            context.startupFailure shouldBe null
            context.getBean(KeyProvider::class.java).activeKeyId shouldBe DevelopmentKeyProvider.DEV_KEY_ID
        }
        runner
            .withPropertyValues(
                "taxfiller.security.issuer=https://id.example",
                "taxfiller.filing.crypto.keys=prod-1:${key()}",
                "taxfiller.filing.crypto.active-key=prod-1",
            ).run { context ->
                context.startupFailure shouldBe null
                context.getBean(KeyProvider::class.java).activeKeyId shouldBe "prod-1"
            }
    }
}
