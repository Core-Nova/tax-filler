package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.ValidationFailedException
import java.util.UUID

/**
 * "Ask about this" (AF58, flag `portal.return_documents`): a chat message may name the record it asks about, as
 * `<service>:<kind>:<uuid>` (`work:request_item:<itemId>`). The service checks only the format and a short allow-list of
 * kinds; whether the record exists is not asked (the firm inbox resolves its title through the BFF). With the flag off
 * the field is ignored on write and left out of every read.
 */
class MessageAbout(
    private val flags: FeatureFlags,
) {
    fun enabled(firmId: UUID): Boolean = flags.enabled(FeatureFlags.RETURN_DOCUMENTS, firmId.toString(), emptySet())

    /** [value] when it is a reference of an allowed kind, else 400 `validation_failed` on `about`. */
    fun checked(value: String): String {
        val at = value.lastIndexOf(SEPARATOR)
        val kind = if (at > 0) value.substring(0, at) else ""
        val id = if (at > 0) value.substring(at + 1) else ""
        if (kind !in KINDS || !UUID_SHAPE.matches(id)) throw ValidationFailedException(FIELD, "invalid")
        return value
    }

    companion object {
        const val FIELD = "about"
        const val REQUEST_ITEM = "work:request_item"

        /** Record kinds a message may be about; a new kind is a line here and in the contract. */
        val KINDS = setOf(REQUEST_ITEM)
        private const val SEPARATOR = ':'
        private val UUID_SHAPE = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    }
}
