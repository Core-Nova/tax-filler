package bg.taxfiller.notification.mapper

import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.model.TextCommand
import bg.taxfiller.notification.model.TextEvent
import com.fasterxml.jackson.core.JacksonException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/**
 * Reads the two inbound text shapes (AF21): the provider-neutral webhook event `{eventId, type, phone}` and the command
 * `notify.sms.requested`. Null for anything that is not of the documented shape; the body is never quoted anywhere.
 */
class TextMessageMapper(
    private val json: ObjectMapper,
) {
    fun event(body: ByteArray): TextEvent? {
        val node = tree(body) ?: return null
        val id = node.path("eventId").asText("").takeIf { EVENT_ID.matches(it) } ?: return null
        val type = node.path("type").asText("").takeIf { TYPE.matches(it) } ?: return null
        val phone = node.path("phone").asText("").takeIf { it.isNotBlank() && it.length <= MAX_PHONE } ?: return null
        return TextEvent(id, type, phone)
    }

    fun command(body: ByteArray): TextCommand? {
        val node = tree(body) ?: return null
        val id = node.path("messageId").asText("").takeIf { MESSAGE_ID.matches(it) } ?: return null
        val template = node.path("template").asText("").takeIf { TYPE.matches(it) } ?: return null
        val locale = TemplateLocale.fromCode(node.path("locale").asText("")) ?: return null
        val recipient = node.path("recipient")
        val userId = runCatching { UUID.fromString(recipient.path("userId").asText("")) }.getOrNull() ?: return null
        val phone = recipient.path("phone").asText("").takeIf { it.isNotBlank() && it.length <= MAX_PHONE } ?: return null
        val params = node.path("params")
        if (!params.isObject || params.size() > MAX_PARAMS) return null
        val values = params.properties().associate { (key, value) -> key to value.asText("") }
        return TextCommand(id, template, locale, userId, phone, values)
    }

    private fun tree(body: ByteArray): JsonNode? =
        try {
            json.readTree(body)?.takeIf { it.isObject }
        } catch (_: JacksonException) {
            null
        }

    private companion object {
        const val MAX_PHONE = 32
        const val MAX_PARAMS = 4
        val EVENT_ID = Regex("^[A-Za-z0-9._:-]{8,100}$")
        val MESSAGE_ID = Regex("^[A-Za-z0-9._:-]{8,100}$")
        val TYPE = Regex("^[a-z][a-z0-9_]{0,39}$")
    }
}
