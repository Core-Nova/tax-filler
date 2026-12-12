package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.EmailEvent
import bg.taxfiller.notification.model.EmailEventType
import bg.taxfiller.notification.model.InvalidEmailEventException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * Reads the provider-neutral event `{eventId, type, email, providerMessageId?}`. Returns null for a type this service
 * does not act on (delivered, opened, ...), throws [InvalidEmailEventException] for anything malformed. The refusal
 * carries no part of the body.
 */
class EmailEventMapper(
    private val json: ObjectMapper,
) {
    fun parse(body: ByteArray): EmailEvent? {
        val node = runCatching { json.readTree(body) }.getOrNull()?.takeIf { it.isObject } ?: throw InvalidEmailEventException()
        val eventId = text(node, "eventId")?.takeIf { EVENT_ID.matches(it) } ?: throw InvalidEmailEventException()
        val typeCode = text(node, "type") ?: throw InvalidEmailEventException()
        val address = text(node, "email")?.takeIf { ADDRESS.matches(it) } ?: throw InvalidEmailEventException()
        val providerId = providerId(node)
        val type = EmailEventType.fromCode(typeCode) ?: return null
        return EmailEvent(eventId, type, address, providerId)
    }

    private fun providerId(node: JsonNode): String? {
        val value = node.get("providerMessageId")
        if (value == null || value.isNull) return null
        return text(node, "providerMessageId") ?: throw InvalidEmailEventException()
    }

    private fun text(
        node: JsonNode,
        field: String,
    ): String? =
        node
            .get(field)
            ?.takeIf { it.isTextual }
            ?.asText()
            ?.takeIf { it.isNotBlank() && it.length <= MAX_TEXT }

    private companion object {
        const val MAX_TEXT = 320
        val EVENT_ID = Regex("^[A-Za-z0-9._:@-]{1,128}$")

        /** One plain address, as the composer demands for a recipient. */
        val ADDRESS = Regex("^[^\\s@,;<>\"]{1,64}@[^\\s@,;<>\"]{1,255}$")
    }
}
