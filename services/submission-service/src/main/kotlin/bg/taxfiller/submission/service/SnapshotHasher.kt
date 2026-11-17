package bg.taxfiller.submission.service

import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import org.springframework.stereotype.Component
import java.security.MessageDigest

/**
 * SHA-256 of a snapshot in a canonical text form (object keys sorted), so the same content gives the
 * same hash before and after the trip through a JSONB column, which does not keep key order.
 */
@Component
class SnapshotHasher(
    json: ObjectMapper,
) {
    private val canonical =
        json
            .copy()
            .configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true)
            .configure(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS, true)

    fun sha256(snapshot: JsonNode): String {
        val text = canonical.writeValueAsString(canonical.convertValue(snapshot, Any::class.java))
        return MessageDigest
            .getInstance("SHA-256")
            .digest(text.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }
}
