package bg.taxfiller.flags.client

import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.model.FlagType
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.LocalDate

/** Reads the snapshot JSON of admin-service into the model. */
class SnapshotParser(
    private val json: ObjectMapper = ObjectMapper(),
) {
    fun parse(body: String): FlagSnapshot {
        val root = json.readTree(body)
        return FlagSnapshot(
            environment = root.path("environment").asText(),
            revision = root.path("revision").asLong(),
            flags = root.path("flags").map(::state),
        )
    }

    private fun state(node: JsonNode): FlagState {
        val rule = node.path("rule").takeIf { it.isObject }?.let(::rule)
        return FlagState(definition(node), rule)
    }

    private fun definition(node: JsonNode): FlagDefinition {
        val type = requireNotNull(FlagType.fromCode(node.path("type").asText())) { "unknown flag type" }
        val default = node.path("default")
        return FlagDefinition(
            key = node.path("key").asText(),
            description = node.path("description").asText(),
            owner = node.path("owner").asText(),
            type = type,
            default = if (type == FlagType.BOOLEAN) default.asBoolean() else default.asText(),
            client = node.path("client").asBoolean(),
            removeBy = LocalDate.parse(node.path("removeBy").asText()),
            variants = node.path("variants").map { it.asText() },
        )
    }

    private fun rule(node: JsonNode): FlagRule =
        FlagRule(
            everyone = node.path("everyone").asBoolean(),
            percentage = node.path("percentage").takeIf { it.isInt }?.asInt(),
            allowList = node.path("allowList").map { it.asText() }.toSet(),
            roles = node.path("roles").map { it.asText() }.toSet(),
            variant = node.path("variant").takeIf { it.isTextual }?.asText(),
        )
}
