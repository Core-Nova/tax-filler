package bg.taxfiller.conversation.model

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * The contract shape of each record type's `data`: checks a merged edit against the type's `*Data` schema and returns
 * it normalised (known fields only, nulls left out). Throws [ValidationFailedException].
 */
fun interface RecordDataShape {
    fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode
}

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val CONVERSATION = "firm.conversation"
    }
}

/**
 * Seals the personal fields of a record (subjects, addresses, bodies) with AES-GCM under the body key from config.
 * The associated data binds a value to its firm, record type and id, so a sealed value copied elsewhere fails to
 * open. Never logs or reports a value.
 */
interface BodyCipher {
    /** The sealed form of [plaintext] and the id of the key it was sealed with. */
    fun seal(
        plaintext: String,
        binding: String,
    ): SealedValue

    fun open(
        value: SealedValue,
        binding: String,
    ): String

    /**
     * A keyed index of [value] (hex HMAC-SHA256 under a key derived from the active body key), so an exact value can
     * be found without storing it. Rotating the active key leaves older indexes unmatched.
     */
    fun index(value: String): String
}

/** A sealed value: the key id and base64 of IV and ciphertext. */
data class SealedValue(
    val keyId: String,
    val payload: String,
)

/** Checks the provider's signature of an inbound webhook call over the exact bytes it sent. */
fun interface InboundSignature {
    /** Whether [signature] (hex HMAC-SHA256 of `timestamp`, a dot and [body]) is the provider's. */
    fun valid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean
}
