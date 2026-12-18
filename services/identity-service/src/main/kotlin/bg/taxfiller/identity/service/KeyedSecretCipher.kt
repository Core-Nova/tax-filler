package bg.taxfiller.identity.service

import bg.taxfiller.security.envelope.AesGcm
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.envelope.KeyRing
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * A sealer whose stored values name their key (P07): `<key id>:<base64>`; a value without the prefix is the legacy
 * key's (written before key ids, under `IDENTITY_MFA_KEY` or `IDENTITY_SIGNING_KEK`). Base64 never holds a colon, so
 * the two forms cannot be confused.
 */
interface RotatingSealer {
    /** The id new values are sealed with; [LEGACY] when no key list is configured. */
    val activeKeyId: String

    /** The id of the key [value] is sealed with ([LEGACY] for a value without a prefix). */
    fun keyIdOf(value: String): String = if (SEPARATOR in value) value.substringBefore(SEPARATOR) else LEGACY

    companion object {
        /** Not a configurable id: [KeyRing] ids are checked against it at start-up. */
        const val LEGACY = "legacy"
        const val SEPARATOR = ':'
    }
}

/** The configuration a sealer refuses (an id of the list named [RotatingSealer.LEGACY]); the message never holds a key. */
internal fun checkNoLegacyId(
    ring: KeyRing?,
    name: String,
) {
    check(ring == null || RotatingSealer.LEGACY !in ring.ids) { "$name may not use the key id ${RotatingSealer.LEGACY}" }
}

/**
 * TOTP secrets and other values read back (managed clients' labels and addresses), AES-256-GCM (P07). With a key list
 * (`IDENTITY_MFA_KEYS`, `kid:base64key,...`, active `IDENTITY_MFA_KEY_ACTIVE`) new values are `kid:base64(iv | ciphertext
 * | tag)`; without one they are written as before, unprefixed under the key derived from the passphrase
 * `IDENTITY_MFA_KEY` ([legacyPassphrase]), which also opens every unprefixed value while it is given. So the passphrase
 * can be replaced by keys with ids, and those rotated, without anybody enrolling their second factor again: the re-seal
 * job moves old values to the active key. Never logs a value or a key.
 */
class KeyedSecretCipher(
    private val ring: KeyRing?,
    legacyPassphrase: String?,
    private val gcm: AesGcm = AesGcm(),
) : SecretCipher,
    RotatingSealer {
    private val legacy: SecretKey? =
        legacyPassphrase?.takeIf { it.isNotEmpty() }?.let {
            SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(it.toByteArray()), "AES")
        }

    private val writeKey: SecretKey = ring?.activeKey() ?: legacy ?: error("IDENTITY_MFA_KEY or IDENTITY_MFA_KEYS must be set")

    init {
        checkNoLegacyId(ring, "IDENTITY_MFA_KEYS")
    }

    override val activeKeyId: String = ring?.activeId ?: RotatingSealer.LEGACY

    override fun encrypt(plain: String): String {
        val sealed = gcm.seal(writeKey, plain.toByteArray(), NO_DATA)
        val encoded = Base64.getEncoder().encodeToString(sealed)
        return if (ring == null) encoded else "${ring.activeId}${RotatingSealer.SEPARATOR}$encoded"
    }

    override fun decrypt(cipherText: String): String {
        val id = keyIdOf(cipherText)
        val key =
            (if (id == RotatingSealer.LEGACY) legacy else ring?.key(id))
                ?: throw EnvelopeException("the value is sealed with a key that is not configured")
        val raw =
            try {
                Base64.getDecoder().decode(cipherText.substringAfter(RotatingSealer.SEPARATOR))
            } catch (_: IllegalArgumentException) {
                throw EnvelopeException("the stored value is not readable")
            }
        return String(gcm.open(key, raw, NO_DATA))
    }

    private companion object {
        val NO_DATA = ByteArray(0)
    }
}

/**
 * The signing keys' key-encryption key with ids (P07): with `IDENTITY_SIGNING_KEKS` (`kid:base64key,...`, active
 * `IDENTITY_SIGNING_KEK_ACTIVE`) a private key is stored as `kekId:base64(nonce | ciphertext | tag)`, the signing key's
 * kid as associated data as before; without it, as before under `IDENTITY_SIGNING_KEK` ([legacy]), which also opens every
 * unprefixed value while it is given. The re-seal job re-wraps stored keys under the active KEK, so a KEK rotation signs
 * nobody out. The messages never contain key material.
 */
class KeyedKeyWrapper(
    private val ring: KeyRing?,
    private val legacy: KeyWrapper?,
    private val gcm: AesGcm = AesGcm(),
) : KeyWrapper,
    RotatingSealer {
    init {
        check(ring != null || legacy != null) { "IDENTITY_SIGNING_KEK or IDENTITY_SIGNING_KEKS must be set" }
        checkNoLegacyId(ring, "IDENTITY_SIGNING_KEKS")
    }

    override val activeKeyId: String = ring?.activeId ?: RotatingSealer.LEGACY

    override fun wrap(
        kid: String,
        plain: ByteArray,
    ): String {
        val keys = ring ?: return checkNotNull(legacy).wrap(kid, plain)
        val sealed = gcm.seal(keys.activeKey(), plain, kid.toByteArray())
        return "${keys.activeId}${RotatingSealer.SEPARATOR}${Base64.getEncoder().encodeToString(sealed)}"
    }

    override fun unwrap(
        kid: String,
        wrapped: String,
    ): ByteArray {
        val id = keyIdOf(wrapped)
        if (id == RotatingSealer.LEGACY) {
            return legacy?.unwrap(kid, wrapped) ?: throw KeyWrapException("signing key $kid is wrapped with a KEK that is not configured")
        }
        val key = ring?.key(id) ?: throw KeyWrapException("signing key $kid is wrapped with a KEK that is not configured")
        return try {
            gcm.open(key, Base64.getDecoder().decode(wrapped.substringAfter(RotatingSealer.SEPARATOR)), kid.toByteArray())
        } catch (_: EnvelopeException) {
            throw KeyWrapException("signing key $kid cannot be opened with the configured IDENTITY_SIGNING_KEKS")
        } catch (_: IllegalArgumentException) {
            throw KeyWrapException("signing key $kid cannot be opened with the configured IDENTITY_SIGNING_KEKS")
        }
    }
}
