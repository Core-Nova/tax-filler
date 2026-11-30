package bg.taxfiller.audit.mapper

import bg.taxfiller.audit.model.AccessCursor
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.Base64
import java.util.UUID

/** The opaque `cursor` of `GET /v1/audit/me`: base64url of `<time>|<decisionId>` of the last entry shown. Pure. */
object AccessCursorCodec {
    private const val MAX_LENGTH = 200

    fun encode(cursor: AccessCursor): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString("${cursor.time}|${cursor.decisionId}".toByteArray(Charsets.UTF_8))

    /** Null when [text] is not a cursor this service wrote. */
    fun decode(text: String): AccessCursor? {
        if (text.length > MAX_LENGTH) return null
        val plain =
            try {
                String(Base64.getUrlDecoder().decode(text), Charsets.UTF_8)
            } catch (_: IllegalArgumentException) {
                return null
            }
        val parts = plain.split('|')
        if (parts.size != 2) return null
        return try {
            AccessCursor(Instant.parse(parts[0]), UUID.fromString(parts[1]).toString())
        } catch (_: DateTimeParseException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }
}
