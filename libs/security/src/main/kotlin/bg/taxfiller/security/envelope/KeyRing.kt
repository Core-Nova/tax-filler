package bg.taxfiller.security.envelope

import java.util.Base64
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * Key-encryption keys (KEKs) by id, and the one new data keys are wrapped with. Old ids stay readable, so a KEK can be
 * rotated: add the new key, make it active, rewrap, then retire the old one. Never logs or prints a key.
 */
class KeyRing(
    keys: Map<String, SecretKey>,
    active: String,
) {
    private val byId: Map<String, SecretKey> = LinkedHashMap(keys)

    /** The id new data keys are wrapped with. */
    val activeId: String = active.trim().ifEmpty { byId.keys.firstOrNull().orEmpty() }

    /** Every id this ring can unwrap with. */
    val ids: Set<String> get() = byId.keys

    init {
        check(byId.isNotEmpty()) { "the key ring has no key" }
        check(activeId in byId) { "the active key id is not in the key ring" }
    }

    /** The key with this id, or null when this deployment does not have it (retired or never configured). */
    fun key(id: String): SecretKey? = byId[id]

    /** The active key. */
    fun activeKey(): SecretKey = byId.getValue(activeId)

    companion object {
        /** Ids as the field key lists already use them; no colon, so a reserved id such as `dek:1` can never clash. */
        val KEY_ID = Regex("^[A-Za-z0-9_.-]{1,32}$")
        private const val KEY_BYTES = 32

        /**
         * Parses `kid1:base64key,kid2:base64key` (32 bytes each, AES-256). [name] is the setting's name for error
         * messages (for example `FILING_DATA_KEKS`); the messages never contain a key.
         */
        fun parse(
            spec: String,
            active: String,
            name: String,
        ): KeyRing {
            val result = LinkedHashMap<String, SecretKey>()
            spec.split(',').map { it.trim() }.filter { it.isNotEmpty() }.forEach {
                val id = it.substringBefore(':')
                check(KEY_ID.matches(id)) { "$name has a key id that is not valid" }
                check(id !in result) { "$name lists a key id twice" }
                result[id] = SecretKeySpec(decode(it.substringAfter(':', ""), name), "AES")
            }
            check(result.isNotEmpty()) { "$name has no key" }
            check(active.isBlank() || active.trim() in result) { "the active key of $name is not in $name" }
            return KeyRing(result, active)
        }

        private fun decode(
            encoded: String,
            name: String,
        ): ByteArray {
            val raw =
                try {
                    Base64.getDecoder().decode(encoded)
                } catch (_: IllegalArgumentException) {
                    error("$name has a key that is not base64")
                }
            check(raw.size == KEY_BYTES) { "$name keys must be $KEY_BYTES bytes (AES-256)" }
            return raw
        }
    }
}
