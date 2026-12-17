package bg.taxfiller.security.envelope

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/** A data key as it is stored: the id of the key-encryption key that wrapped it and base64(iv | wrapped key | tag). */
data class WrappedKey(
    val kekId: String,
    val wrapped: String,
) {
    /** Never prints the wrapped bytes (they are not secret alone, but have no place in a log). */
    override fun toString(): String = "WrappedKey(kekId=$kekId)"
}

/**
 * Envelope encryption (AC09): each owner (a taxpayer) has its own data key (DEK) that seals that owner's values; the DEK
 * is stored only wrapped by a key-encryption key (KEK) of the [KeyRing]. Destroying the wrapped DEK makes every copy of
 * the owner's ciphertext unreadable (crypto-shredding). The associated data of the wrap is the owner, so a wrapped key
 * copied to another owner's row does not open.
 */
class DataKeyWrapper(
    private val ring: KeyRing,
    private val gcm: AesGcm = AesGcm(),
    private val random: SecureRandom = SecureRandom(),
) {
    /** A fresh random 256-bit data key. */
    fun newDataKey(): SecretKey = SecretKeySpec(ByteArray(DEK_BYTES).also { random.nextBytes(it) }, "AES")

    /** Wraps [dataKey] for [owner] with the active KEK. */
    fun wrap(
        dataKey: SecretKey,
        owner: String,
    ): WrappedKey {
        val sealed = gcm.seal(ring.activeKey(), dataKey.encoded, associatedData(owner))
        return WrappedKey(ring.activeId, Base64.getEncoder().encodeToString(sealed))
    }

    /** Unwraps [key] of [owner]; fails with [EnvelopeException] for an unknown KEK id, another owner or a changed byte. */
    fun unwrap(
        key: WrappedKey,
        owner: String,
    ): SecretKey {
        val kek = ring.key(key.kekId) ?: throw EnvelopeException("unknown key-encryption key id ${key.kekId}")
        val raw =
            try {
                Base64.getDecoder().decode(key.wrapped)
            } catch (_: IllegalArgumentException) {
                throw EnvelopeException("the wrapped key is not readable")
            }
        val opened = gcm.open(kek, raw, associatedData(owner))
        if (opened.size != DEK_BYTES) throw EnvelopeException("the wrapped key has the wrong length")
        return SecretKeySpec(opened, "AES")
    }

    /** True when [key] was wrapped with a KEK that is no longer the active one (rotation: rewrap it). */
    fun needsRewrap(key: WrappedKey): Boolean = key.kekId != ring.activeId

    /** The id of the active KEK. */
    val activeKekId: String get() = ring.activeId

    private fun associatedData(owner: String): ByteArray = "dek|$owner".toByteArray(Charsets.UTF_8)

    private companion object {
        const val DEK_BYTES = 32
    }
}
