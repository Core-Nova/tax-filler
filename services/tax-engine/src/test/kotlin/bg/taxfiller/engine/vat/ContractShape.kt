package bg.taxfiller.engine.vat

import bg.taxfiller.testing.ServedContract
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory

/**
 * A response body against its schema in `contracts/openapi/tax-engine.yaml`, all the way down (TX10): every required field is
 * there, no field the contract does not name, no null where the contract has none.
 */
object ContractShape {
    private val contract: JsonNode = ObjectMapper(YAMLFactory()).readTree(ServedContract.contractFile("tax-engine"))

    /** What is wrong with [body] as schema [name], by path; empty when it fits. */
    fun problems(
        name: String,
        body: JsonNode,
    ): List<String> = check("$", contract.path("components").path("schemas").path(name), body)

    private fun check(
        path: String,
        schema: JsonNode,
        value: JsonNode,
    ): List<String> {
        val ref = schema.path("\$ref").asText("")
        if (ref.isNotEmpty()) return check(path, contract.at(ref.removePrefix("#")), value)
        val choices = schema.path("oneOf").toList()
        if (value.isNull) return if ((choices + listOf(schema)).any { "null" in types(it) }) emptyList() else listOf("$path is null")
        if (choices.isNotEmpty()) return check(path, choices.first { types(it) != listOf("null") }, value)
        return when {
            value.isObject -> objectProblems(path, schema, value)
            value.isArray -> value.flatMapIndexed { i, item -> check("$path[$i]", schema.path("items"), item) }
            else -> enumProblems(path, schema, value)
        }
    }

    private fun objectProblems(
        path: String,
        schema: JsonNode,
        value: JsonNode,
    ): List<String> {
        val missing =
            schema
                .path("required")
                .map { it.asText() }
                .filterNot(value::has)
                .map { "$path.$it is missing" }
        val named = schema.path("properties")
        if (named.isMissingNode) return missing
        return missing +
            value.properties().asSequence().flatMap { (key, item) ->
                if (named.has(key)) check("$path.$key", named.path(key), item) else listOf("$path.$key is not in the contract")
            }
    }

    private fun enumProblems(
        path: String,
        schema: JsonNode,
        value: JsonNode,
    ): List<String> {
        val values = schema.path("enum").map { it.asText() }
        return if (values.isEmpty() || value.asText() in values) emptyList() else listOf("$path has a value outside the enum")
    }

    private fun types(schema: JsonNode): List<String> =
        schema.path("type").let { t ->
            if (t.isArray) t.map { it.asText() } else listOf(t.asText())
        }
}
