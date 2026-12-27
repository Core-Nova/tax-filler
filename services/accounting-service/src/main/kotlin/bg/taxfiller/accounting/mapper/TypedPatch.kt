package bg.taxfiller.accounting.mapper

import bg.taxfiller.accounting.model.FieldProblem
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.records.MergePatch
import com.fasterxml.jackson.databind.JsonMappingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/** A value after a merge patch, and the top-level fields that changed. */
data class Patched<T>(
    val value: T,
    val changes: List<String>,
)

/**
 * JSON Merge Patch over the fields of [type] a person may change. A field that is not one of them is
 * `unknown_field`, a value of the wrong shape `invalid`: both 400 with the field's name and never its value.
 */
class TypedPatch<T : Any>(
    private val json: ObjectMapper,
    private val type: Class<T>,
) {
    private val fields: Set<String> =
        json.serializationConfig
            .introspect(json.constructType(type))
            .findProperties()
            .filter { it.couldSerialize() }
            .map { it.name }
            .toSet()

    fun apply(
        current: T,
        patch: JsonNode,
    ): Patched<T> {
        if (!patch.isObject) throw ValidationFailedException("body", "invalid")
        val unknown =
            patch
                .fieldNames()
                .asSequence()
                .filter { it !in fields }
                .toList()
        if (unknown.isNotEmpty()) throw ValidationFailedException(unknown.map { FieldProblem(it, "unknown_field") })
        val before = json.valueToTree<JsonNode>(current)
        val value = read(MergePatch.apply(before, patch))
        return Patched(value, MergePatch.changedFields(before, json.valueToTree(value)))
    }

    /** [tree] as [type]; 400 naming the field that does not fit. */
    fun read(tree: JsonNode): T =
        try {
            json.treeToValue(tree, type)
        } catch (e: JsonMappingException) {
            throw ValidationFailedException(pathOf(e), "invalid").apply { initCause(e) }
        }

    private fun pathOf(e: JsonMappingException): String =
        e.path
            .fold("") { path, at ->
                when {
                    at.fieldName == null -> "$path[${at.index}]"
                    path.isEmpty() -> at.fieldName
                    else -> "$path.${at.fieldName}"
                }
            }.ifEmpty { "body" }
}
