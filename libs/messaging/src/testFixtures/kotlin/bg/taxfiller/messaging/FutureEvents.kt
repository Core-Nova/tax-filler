package bg.taxfiller.messaging

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Sample payloads for the tolerant-reader tests (PV15b): a consumer must read what a newer producer sends. The payload
 * is a realistic one of the subject (synthetic ids only) plus fields the consumer has never heard of, at the top and
 * nested, and a `schemaVersion` one above the subject's current one (`contracts/events/versions.yaml`).
 */
object FutureEvents {
    const val UNKNOWN_FIELD = "fieldAddedInAFutureVersion"
    const val UNKNOWN_NESTED = "nestedFromTheFuture"
    private val mapper = ObjectMapper()

    /** The version a producer one release ahead stamps on [subject]. */
    fun newerVersion(subject: String): Int = EventVersions.current(subject) + 1

    /** [payload] (a JSON object) with the unknown fields added and `schemaVersion` set to [newerVersion]. */
    fun newer(
        subject: String,
        payload: String,
    ): ByteArray {
        val node = mapper.readTree(payload) as ObjectNode
        node.put(EventVersions.FIELD, newerVersion(subject))
        node.put(UNKNOWN_FIELD, "x")
        node
            .putObject(UNKNOWN_NESTED)
            .put("a", 1)
            .putArray("b")
            .add("c")
        return mapper.writeValueAsBytes(node)
    }

    /** A first delivery of [data] as a consumer's handler receives it. */
    fun event(
        subject: String,
        data: ByteArray,
        messageId: String = UUID.randomUUID().toString(),
        deliveries: Long = 1,
    ): Event = Event(subject, data, messageId, deliveries)

    /** [newer] wrapped as a first delivery. */
    fun newerEvent(
        subject: String,
        payload: String,
    ): Event = event(subject, newer(subject, payload))
}
