package bg.taxfiller.messaging

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/**
 * Payload schema versions (PV15). The table is `contracts/events/versions.yaml`, copied into the jar at build time as
 * `events/versions.yaml`. Every payload carries `schemaVersion`; one without it is version 1.
 */
object EventVersions {
    const val FIELD = "schemaVersion"
    private const val RESOURCE = "/events/versions.yaml"
    private val mapper = ObjectMapper()

    /** Subject → current version, as the contract lists them. */
    val CURRENT: Map<String, Int> by lazy { parse(readResource()) }

    /** The current version of [subject]; 1 for a subject the table does not list. */
    fun current(subject: String): Int = CURRENT[subject] ?: 1

    /** The version a payload declares: its `schemaVersion`, or 1 when it has none or is not a JSON object. */
    fun of(data: ByteArray): Int = (objectOf(data)?.get(FIELD)?.takeIf(JsonNode::isInt)?.asInt()) ?: 1

    /**
     * [data] with `schemaVersion` set to the current version of [subject] when it is a JSON object without one; any
     * other payload (one that already declares a version, a non-object, not JSON) is returned unchanged.
     */
    fun stamp(
        subject: String,
        data: ByteArray,
    ): ByteArray {
        val node = objectOf(data) ?: return data
        if (node.has(FIELD)) return data
        val stamped = mapper.createObjectNode().put(FIELD, current(subject))
        stamped.setAll<JsonNode>(node)
        return mapper.writeValueAsBytes(stamped)
    }

    internal fun objectOf(data: ByteArray): ObjectNode? = runCatching { mapper.readTree(data) as? ObjectNode }.getOrNull()

    /** Reads the `events:` block of the versions file: lines of `  <subject>: <version>`. */
    internal fun parse(text: String): Map<String, Int> {
        val entry = Regex("""^\s{2}([A-Za-z0-9_.>*-]+):\s*(\d+)\s*$""")
        return text
            .lineSequence()
            .dropWhile { it.trim() != "events:" }
            .drop(1)
            .mapNotNull { entry.find(it) }
            .associate { it.groupValues[1] to it.groupValues[2].toInt() }
    }

    private fun readResource(): String =
        requireNotNull(EventVersions::class.java.getResourceAsStream(RESOURCE)) { "events/versions.yaml missing from the jar" }
            .use { it.readBytes().toString(Charsets.UTF_8) }
}

/** Turns a payload of one version of one subject into the next version (PV15). Registered in [Upcasters]. */
fun interface EventUpcaster {
    fun upcast(payload: ObjectNode): ObjectNode
}

/**
 * The upcasters a consumer applies before its handler: for a subject, the step from version n to n + 1, chained until
 * no step is left. A payload newer than every step is passed on as it is (consumers read tolerantly).
 */
class Upcasters(
    private val steps: Map<Pair<String, Int>, EventUpcaster> = emptyMap(),
) {
    private val mapper = ObjectMapper()

    fun apply(
        subject: String,
        data: ByteArray,
    ): ByteArray {
        var node = EventVersions.objectOf(data) ?: return data
        var version = node.get(EventVersions.FIELD)?.takeIf(JsonNode::isInt)?.asInt() ?: 1
        var changed = false
        while (true) {
            val step = steps[subject to version] ?: break
            node = step.upcast(node.deepCopy())
            version += 1
            node.put(EventVersions.FIELD, version)
            changed = true
        }
        return if (changed) mapper.writeValueAsBytes(node) else data
    }

    companion object {
        val NONE = Upcasters()
    }
}
