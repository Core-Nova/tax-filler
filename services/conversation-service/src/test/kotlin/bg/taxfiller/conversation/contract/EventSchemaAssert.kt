package bg.taxfiller.conversation.contract

import bg.taxfiller.messaging.EventVersions
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper
import com.networknt.schema.JsonSchemaFactory
import com.networknt.schema.SchemaValidatorsConfig
import com.networknt.schema.SpecVersion
import java.nio.file.Files
import java.nio.file.Path

/**
 * TP05: validates the payload of an event the service built against its schema in `contracts/asyncapi/events.yaml`
 * (the channel whose address is the subject), after the publisher's `schemaVersion` stamp, and reports a field the
 * schema does not declare. The same file exists in each producing service's tests (libs are out of reach of the item);
 * the repo-level check is `scripts/event-contracts.mjs`.
 */
object EventSchemaAssert {
    private val json = ObjectMapper()
    private val catalogue: JsonNode by lazy { YAMLMapper().readTree(Files.readString(catalogueFile())) }
    private val factory = JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012)
    private val config = SchemaValidatorsConfig.builder().formatAssertionsEnabled(true).build()

    /** Problems of [payload] as the publisher would send it on [subject]; empty when it satisfies the contract. */
    fun problems(
        subject: String,
        payload: String,
    ): List<String> {
        val schemaName = schemaNameOf(subject) ?: return listOf("$subject is not a channel of the catalogue")
        val stamped = json.readTree(EventVersions.stamp(subject, payload.toByteArray()))
        val schema = factory.getSchema(rootFor(schemaName), config)
        val violations = schema.validate(stamped).map { it.message }
        val declared = declaredFields(catalogue.at("/components/schemas/$schemaName"))
        val undeclared =
            stamped
                .fieldNames()
                .asSequence()
                .filter { it !in declared }
                .map { "undeclared field $it" }
        return violations + undeclared
    }

    fun assertValid(
        subject: String,
        payload: String,
    ) {
        val found = problems(subject, payload)
        check(found.isEmpty()) { "$subject does not match contracts/asyncapi/events.yaml: $found" }
    }

    private fun schemaNameOf(subject: String): String? {
        val messages = catalogue.at("/components/messages")
        val channel =
            catalogue
                .at("/channels")
                .elements()
                .asSequence()
                .firstOrNull { it.path("address").asText() == subject }
        val message =
            channel
                ?.path("messages")
                ?.elements()
                ?.asSequence()
                ?.firstOrNull() ?: return null
        return messages
            .path(message.path("\$ref").asText().substringAfterLast('/'))
            .path("payload")
            .path("\$ref")
            .asText()
            .substringAfterLast('/')
    }

    private fun rootFor(schemaName: String): JsonNode {
        val root: ObjectNode = json.createObjectNode()
        root.set<JsonNode>("components", catalogue.path("components"))
        root.put("\$ref", "#/components/schemas/$schemaName")
        return root
    }

    /** The property names of a schema with `allOf` and `\$ref` followed. */
    private fun declaredFields(schema: JsonNode): Set<String> {
        val ref = schema.path("\$ref").asText()
        if (ref.isNotEmpty()) return declaredFields(catalogue.at(ref.removePrefix("#")))
        val own =
            schema
                .path("properties")
                .fieldNames()
                .asSequence()
                .toSet()
        return own +
            schema
                .path("allOf")
                .elements()
                .asSequence()
                .flatMap { declaredFields(it) }
    }

    private fun catalogueFile(): Path {
        var dir: Path? = Path.of("").toAbsolutePath()
        while (dir != null) {
            val file = dir.resolve("contracts/asyncapi/events.yaml")
            if (Files.exists(file)) return file
            dir = dir.parent
        }
        error("contracts/asyncapi/events.yaml not found above ${Path.of("").toAbsolutePath()}")
    }
}
