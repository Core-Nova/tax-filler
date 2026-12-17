package bg.taxfiller.filing.crypto

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.util.UUID
import javax.crypto.spec.SecretKeySpec

/** AC09: the cipher seals with the taxpayer's data key when it gets one, and opens both kinds by the stored key id. */
class TaxpayerFieldCipherTest {
    private val caseId = UUID.randomUUID()
    private val legacy = AesGcmFieldCipher(DevelopmentKeyProvider)

    private class FakeKeys(
        var write: Boolean,
        var key: TaxpayerKey,
    ) : TaxpayerKeys {
        var shredded = false

        override fun writeKey(caseId: UUID): TaxpayerKey? = key.takeIf { write }

        override fun readKey(caseId: UUID): TaxpayerKey {
            if (shredded) throw FieldCipherException("the taxpayer's data key was shredded")
            return key
        }
    }

    private fun key(
        fill: Byte,
        taxpayer: UUID = UUID(0, 1),
    ) = TaxpayerKey(taxpayer, SecretKeySpec(ByteArray(32) { fill }, "AES"))

    @Test
    fun `with a data key a value is sealed under dek-1 and opens again, bound to case, column and taxpayer`() {
        val keys = FakeKeys(true, key(7))
        val cipher = TaxpayerFieldCipher(legacy, { keys })

        val sealed = cipher.encrypt("synthetic-iban", caseId, "iban_enc")
        sealed.keyId shouldBe TaxpayerKeys.DEK_KEY_ID
        sealed.payload shouldNotContain "synthetic"
        cipher.decrypt(sealed, caseId, "iban_enc") shouldBe "synthetic-iban"

        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, caseId, "egn_enc") }
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, UUID.randomUUID(), "iban_enc") }
        keys.key = key(7, UUID(0, 2))
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, caseId, "iban_enc") }
        keys.key = key(8)
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, caseId, "iban_enc") }
    }

    @Test
    fun `without a data key the service-wide key seals, and such values stay readable once data keys are on`() {
        val keys = FakeKeys(false, key(7))
        val cipher = TaxpayerFieldCipher(legacy, { keys })

        val old = cipher.encrypt("synthetic-address", caseId, "address_enc")
        old.keyId shouldBe DevelopmentKeyProvider.DEV_KEY_ID
        keys.write = true
        cipher.decrypt(old, caseId, "address_enc") shouldBe "synthetic-address"
        val new = cipher.encrypt("synthetic-address", caseId, "address_enc")
        new.keyId shouldBe TaxpayerKeys.DEK_KEY_ID
        keys.write = false
        cipher.decrypt(new, caseId, "address_enc") shouldBe "synthetic-address"
    }

    @Test
    fun `a shredded key or an unknown data key version leaves the value unreadable`() {
        val keys = FakeKeys(true, key(7))
        val cipher = TaxpayerFieldCipher(legacy, { keys })
        val sealed = cipher.encrypt("synthetic", caseId, "note_enc")

        shouldThrow<FieldCipherException> { cipher.decrypt(sealed.copy(keyId = "dek:2"), caseId, "note_enc") }
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed.copy(payload = "%%%"), caseId, "note_enc") }
        keys.shredded = true
        shouldThrow<FieldCipherException> { cipher.decrypt(sealed, caseId, "note_enc") }
        TaxpayerKeys.isDataKeyId("dek:1") shouldBe true
        TaxpayerKeys.isDataKeyId(DevelopmentKeyProvider.DEV_KEY_ID) shouldBe false
        TaxpayerKeys.isDataKeyId(null) shouldBe false
        key(1).toString() shouldNotContain "SecretKeySpec"
    }
}
