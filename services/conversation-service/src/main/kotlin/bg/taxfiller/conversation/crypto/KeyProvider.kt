package bg.taxfiller.conversation.crypto

import java.security.MessageDigest
import java.util.Base64
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

private const val KEY_BYTES = 32

/** Where the body keys come from. Decryption picks a key by the id stored with the row, so keys can be rotated. */
interface KeyProvider {
    /** The key id new values are sealed with. */
    val activeKeyId: String

    /** The key with this id, or null when this deployment does not know it. */
    fun key(keyId: String): SecretKey?

    /** Every key id this deployment can open, the active one first. */
    val keyIds: List<String>
}

/** Keys read from `CONVERSATION_BODY_KEYS` (`kid1:base64key,kid2:base64key`); `CONVERSATION_BODY_KEY_ACTIVE` names the one used for new values. */
class EnvKeyProvider(
    keys: String,
    active: String,
) : KeyProvider {
    private val byId: Map<String, SecretKey> = parse(keys)

    override val activeKeyId: String = active.trim().ifEmpty { byId.keys.first() }

    init {
        check(activeKeyId in byId) { "CONVERSATION_BODY_KEY_ACTIVE names a key that is not in CONVERSATION_BODY_KEYS" }
    }

    override fun key(keyId: String): SecretKey? = byId[keyId]

    override val keyIds: List<String> get() = listOf(activeKeyId) + (byId.keys - activeKeyId)

    private companion object {
        val KEY_ID = Regex("^[A-Za-z0-9_.-]{1,32}$")

        fun parse(keys: String): Map<String, SecretKey> {
            val result = LinkedHashMap<String, SecretKey>()
            keys.split(',').map { it.trim() }.filter { it.isNotEmpty() }.forEach {
                val id = it.substringBefore(':')
                check(KEY_ID.matches(id)) { "CONVERSATION_BODY_KEYS has a key id that is not valid" }
                check(id !in result) { "CONVERSATION_BODY_KEYS lists a key id twice" }
                result[id] = SecretKeySpec(decode(it.substringAfter(':', "")), "AES")
            }
            check(result.isNotEmpty()) { "CONVERSATION_BODY_KEYS has no key" }
            return result
        }

        fun decode(encoded: String): ByteArray {
            val raw =
                try {
                    Base64.getDecoder().decode(encoded)
                } catch (_: IllegalArgumentException) {
                    error("CONVERSATION_BODY_KEYS has a key that is not base64")
                }
            check(raw.size == KEY_BYTES) { "CONVERSATION_BODY_KEYS keys must be $KEY_BYTES bytes (AES-256)" }
            return raw
        }
    }
}

/** A fixed, public key for local runs and tests. Anything sealed with it is as good as unencrypted. */
object DevelopmentKeyProvider : KeyProvider {
    const val DEV_KEY_ID = "dev-insecure-key"

    private val key: SecretKey =
        SecretKeySpec(
            MessageDigest
                .getInstance("SHA-256")
                .digest("conversation-service development body key, public and not secret".toByteArray()),
            "AES",
        )

    override val activeKeyId: String = DEV_KEY_ID

    override fun key(keyId: String): SecretKey? = key.takeIf { keyId == DEV_KEY_ID }

    override val keyIds: List<String> = listOf(DEV_KEY_ID)
}

/** Chooses the provider for a deployment. */
object KeyProviders {
    /**
     * Configured keys win. With none, the development key is used, but never behind an https issuer: every
     * cluster environment has one, so a deployment that forgot its keys stops instead of storing personal
     * message bodies under a public key.
     */
    fun create(
        keys: String,
        active: String,
        issuer: String,
    ): KeyProvider {
        if (keys.isNotBlank()) return EnvKeyProvider(keys, active)
        check(!issuer.startsWith("https://")) { "CONVERSATION_BODY_KEYS must be set when the issuer is https" }
        return DevelopmentKeyProvider
    }
}
