package bg.taxfiller.accounting.crypto

import bg.taxfiller.accounting.entity.SealedValue
import bg.taxfiller.security.envelope.AesGcm
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.envelope.KeyRing
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.spec.SecretKeySpec

/**
 * Seals the personal data of payroll with AES-256-GCM (libs/security). The associated data is the binding the caller
 * names (firm, record type and id), so a value copied to another row fails to open. Messages never hold a value.
 */
class FieldCipher(
    private val keys: KeyRing,
    private val aes: AesGcm = AesGcm(),
) {
    val activeKeyId: String get() = keys.activeId

    fun seal(
        plaintext: String,
        binding: String,
    ): SealedValue {
        val sealed = aes.seal(keys.activeKey(), plaintext.toByteArray(), binding.toByteArray())
        return SealedValue(keys.activeId, Base64.getEncoder().encodeToString(sealed))
    }

    fun open(
        value: SealedValue,
        binding: String,
    ): String {
        val key = keys.key(value.keyId) ?: throw EnvelopeException("unknown key id")
        val raw =
            runCatching { Base64.getDecoder().decode(value.payload) }.getOrNull()
                ?: throw EnvelopeException("the sealed value is not readable")
        return String(aes.open(key, raw, binding.toByteArray()))
    }
}

/** The field keys of a deployment. */
object FieldKeys {
    private const val DEV_KEY_ID = "dev-insecure-key"
    private const val SETTING = "ACCOUNTING_FIELD_KEYS"

    /**
     * The configured keys. With none, a fixed public key for local runs and tests, but never behind an https issuer: every
     * cluster environment has one, so a deployment that forgot its keys stops instead of sealing people under a public key.
     */
    fun ring(
        keys: String,
        active: String,
        issuer: String,
    ): KeyRing {
        if (keys.isNotBlank()) return KeyRing.parse(keys, active, SETTING)
        check(!issuer.startsWith("https://")) { "$SETTING must be set when the issuer is https" }
        val key =
            MessageDigest
                .getInstance(
                    "SHA-256",
                ).digest("accounting-service development field key, public and not secret".toByteArray())
        return KeyRing(mapOf(DEV_KEY_ID to SecretKeySpec(key, "AES")), DEV_KEY_ID)
    }
}
