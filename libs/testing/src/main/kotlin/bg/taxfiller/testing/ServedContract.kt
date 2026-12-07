package bg.taxfiller.testing

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import java.nio.file.Files
import java.nio.file.Path

private val JSON = ObjectMapper()
private val YAML = ObjectMapper(YAMLFactory())
private val METHODS = listOf("get", "put", "post", "delete", "patch")
private val PATH_PARAM = Regex("\\{[^}]+}")

/** One OpenAPI document, read as a tree: its operations by `METHOD /path` (parameter names blanked) and their shapes. */
private class Spec(
    val root: JsonNode,
) {
    /** Every operation except the actuator's, keyed `GET /v1/cases/{}`. */
    fun operations(): Map<String, Operation> {
        val found = sortedMapOf<String, Operation>()
        root.path("paths").properties().forEach { (path, item) ->
            if (path.startsWith("/actuator")) return@forEach
            METHODS.filter { item.has(it) }.forEach { method ->
                found["${method.uppercase()} ${path.replace(PATH_PARAM, "{}")}"] = Operation(item, item.path(method))
            }
        }
        return found
    }

    fun resolve(node: JsonNode): JsonNode {
        val ref = node.path("\$ref").asText("")
        if (!ref.startsWith("#/")) return node
        return ref.removePrefix("#/").split('/').fold(root) { at, part -> at.path(part) }
    }

    /** Query parameter names of an operation (path-level parameters included). */
    fun queryNames(op: Operation): Set<String> =
        (op.item.path("parameters") + op.node.path("parameters"))
            .map { resolve(it) }
            .filter { it.path("in").asText() == "query" }
            .map { it.path("name").asText() }
            .toSet()

    /** The JSON schema of a request or response `content` (springdoc labels JSON with the wildcard media type), or null when it has none. */
    fun jsonSchema(content: JsonNode): JsonNode? =
        content
            .properties()
            .firstOrNull { (type, _) -> type.contains("json") || type == "*/*" }
            ?.value
            ?.get("schema")

    /** Top-level property names of a schema (through `$ref`, `allOf` and arrays), or null when it names none. */
    fun propertyNames(schema: JsonNode?): Set<String>? {
        if (schema == null) return null
        val resolved = resolve(schema)
        if (resolved.has("items")) return propertyNames(resolved.path("items"))
        val names =
            resolved
                .path("properties")
                .fieldNames()
                .asSequence()
                .toMutableSet()
        resolved.path("allOf").forEach { part -> propertyNames(part)?.let { names += it } }
        return names.ifEmpty { null }
    }

    /** The JSON schema of the first 2xx response that has one. */
    fun successSchema(op: Operation): JsonNode? =
        op.node
            .path("responses")
            .properties()
            .filter { (code, _) -> code.startsWith("2") }
            .sortedBy { (code, _) -> code }
            .firstNotNullOfOrNull { (_, response) -> jsonSchema(resolve(response).path("content")) }

    fun requestSchema(op: Operation): JsonNode? = jsonSchema(resolve(op.node.path("requestBody")).path("content"))

    fun hasRequestBody(op: Operation): Boolean = op.node.has("requestBody")
}

private class Operation(
    val item: JsonNode,
    val node: JsonNode,
)

private fun nameDifferences(
    where: String,
    served: Set<String>?,
    contract: Set<String>?,
): List<String> {
    if (served == null || contract == null) return emptyList()
    return (served - contract).map { "$where: `$it` is served but not in the contract" } +
        (contract - served).map { "$where: `$it` is in the contract but not served" }
}

private fun operationProblems(
    key: String,
    served: Spec,
    servedOp: Operation,
    contract: Spec,
    contractOp: Operation,
): List<String> {
    val problems = mutableListOf<String>()
    problems += nameDifferences("$key query", served.queryNames(servedOp), contract.queryNames(contractOp))
    if (served.hasRequestBody(servedOp) != contract.hasRequestBody(contractOp)) {
        val side =
            if (served.hasRequestBody(
                    servedOp,
                )
            ) {
                "served with a request body, the contract has none"
            } else {
                "the contract has a request body, the service takes none"
            }
        problems += "$key: $side"
    }
    problems +=
        nameDifferences(
            "$key request",
            served.propertyNames(served.requestSchema(servedOp)),
            contract.propertyNames(contract.requestSchema(contractOp)),
        )
    problems +=
        nameDifferences(
            "$key response",
            served.propertyNames(served.successSchema(servedOp)),
            contract.propertyNames(contract.successSchema(contractOp)),
        )
    return problems
}

/**
 * AX03: what a service serves (springdoc `/v3/api-docs`, FastAPI `/openapi.json`) against its file in
 * contracts/openapi. Compares the operations (method and path, parameter names ignored), the query parameter
 * names, whether a request body is taken, and the top-level property names of the JSON request and of the first
 * 2xx JSON response. Free-form objects (no properties on either side) are not compared. The code is right when
 * the two differ (contracts/README.md): fix the contract. [ignore] holds problem prefixes (an operation key such
 * as `GET /v1/cases/{}`) that springdoc cannot describe, each with its reason at the call site.
 */
object ServedContract {
    fun problems(
        servedJson: String,
        contractYaml: String,
        ignore: Set<String> = emptySet(),
    ): List<String> {
        val served = Spec(JSON.readTree(servedJson))
        val contract = Spec(YAML.readTree(contractYaml))
        val servedOps = served.operations()
        val contractOps = contract.operations()
        val problems = mutableListOf<String>()
        (servedOps.keys - contractOps.keys).forEach { problems += "$it: served but not in the contract" }
        (contractOps.keys - servedOps.keys).forEach { problems += "$it: in the contract but not served" }
        (servedOps.keys intersect contractOps.keys).forEach { key ->
            problems += operationProblems(key, served, servedOps.getValue(key), contract, contractOps.getValue(key))
        }
        return problems.filterNot { problem -> ignore.any { problem.startsWith(it) } }.sorted()
    }

    /** The contract file `contracts/openapi/<name>.yaml`, found from the working directory upwards. */
    fun contractFile(name: String): String {
        var dir: Path? = Path.of("").toAbsolutePath()
        while (dir != null) {
            val file = dir.resolve("contracts/openapi/$name.yaml")
            if (Files.exists(file)) return Files.readString(file)
            dir = dir.parent
        }
        error("contracts/openapi/$name.yaml not found above ${Path.of("").toAbsolutePath()}")
    }
}
