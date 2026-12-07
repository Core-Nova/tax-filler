package bg.taxfiller.records

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode

/** JSON Merge Patch (RFC 7396) of a record's `data`, sent as `application/merge-patch+json`. */
object MergePatch {
    const val MEDIA_TYPE = "application/merge-patch+json"

    /** [target] with [patch] applied: `null` removes a member, an object merges, anything else replaces. */
    fun apply(
        target: JsonNode,
        patch: JsonNode,
    ): JsonNode {
        if (!patch.isObject) return patch.deepCopy()
        val result: ObjectNode = if (target.isObject) (target as ObjectNode).deepCopy() else JsonNodeFactory.instance.objectNode()
        patch.properties().forEach { (name, value) ->
            if (value.isNull) {
                result.remove(name)
            } else {
                result.set<JsonNode>(name, apply(result.path(name), value))
            }
        }
        return result
    }

    /** The top-level field names whose value differs between [before] and [after] (for the history line), sorted. */
    fun changedFields(
        before: JsonNode,
        after: JsonNode,
    ): List<String> {
        val names = before.fieldNames().asSequence().toSet() + after.fieldNames().asSequence().toSet()
        return names.filter { before.get(it) != after.get(it) }.sorted()
    }
}
