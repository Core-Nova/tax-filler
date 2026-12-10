package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.RecordQuery
import bg.taxfiller.billing.model.ValidationFailedException
import java.util.Base64

/**
 * The opaque `cursor` of the lists: the offset of the next page, base64url. Lists page by offset for now, so a page can
 * repeat or skip a row that moved meanwhile.
 */
internal object OffsetCursor {
    private const val PREFIX = "o:"
    private const val CURSOR = "cursor"
    private const val LIMIT = "limit"

    /** The offset [cursor] names (0 without one): 400 `validation_failed` on `cursor` when it is not one of ours. */
    fun offsetOf(cursor: String?): Int {
        if (cursor == null) return 0
        val decoded = runCatching { String(Base64.getUrlDecoder().decode(cursor)) }.getOrNull()
        val offset = decoded?.removePrefix(PREFIX)?.toIntOrNull()
        if (decoded == null || !decoded.startsWith(PREFIX) || offset == null || offset < 0) {
            throw ValidationFailedException(CURSOR, "invalid")
        }
        return offset
    }

    fun of(offset: Int): String = Base64.getUrlEncoder().withoutPadding().encodeToString("$PREFIX$offset".toByteArray())

    /** [limit] when it is 1 to 100, else 400 `validation_failed` on `limit`. */
    fun checkedLimit(limit: Int): Int {
        if (limit !in 1..RecordQuery.MAX_LIMIT) throw ValidationFailedException(LIMIT, "out_of_range")
        return limit
    }
}
