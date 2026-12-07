package bg.taxfiller.records

/** `If-Match` and `ETag` carry the record `version` quoted (`"7"`); a weak tag (`W/"7"`) is read the same. */
object IfMatch {
    private val TAG = Regex("^(W/)?\"([1-9][0-9]{0,8})\"$")

    /** The version in an `If-Match` header; 428 `if_match_required` when it is missing or not a version. */
    fun version(header: String?): Int {
        val match = header?.trim()?.let { TAG.matchEntire(it) } ?: throw PreconditionRequiredException()
        return match.groupValues[2].toInt()
    }

    /** The `ETag` of a record at [version]. */
    fun etag(version: Int): String = "\"$version\""

    /** 409 `record_changed` (with the current version) when the caller read another version than [current]. */
    fun require(
        header: String?,
        current: Int,
    ) {
        if (version(header) != current) throw RecordChangedException(current)
    }
}

/** 409 `record_locked` when the record has a [lock]: issued, signed, filed or sent records never change. */
fun requireUnlocked(lock: RecordLock?) {
    if (lock != null) throw RecordLockedException(lock.reason)
}
