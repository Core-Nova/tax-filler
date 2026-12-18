package bg.taxfiller.security.rotation

/** What re-sealing one row came to. */
enum class ResealOutcome {
    /** Sealed again with the active key (and its keyed indexes recomputed). */
    RESEALED,

    /** Changed or gone since it was read (compare-and-set lost), or already on the active key: left for the next walk. */
    CHANGED,

    /** Its key is not configured or the value does not open: left as it is and counted. */
    UNREADABLE,
}

/**
 * One kind of sealed row a service moves to the active key (P07): a table, or the sealed rows of a record store. The
 * SQL stays in the service; the walk, the batching and the reporting are [KeyRotationJob]'s. Rows are ordered by a key
 * the source chooses; [R] carries it, so the walk can continue after the last row of a batch.
 */
interface ResealSource<R : Any> {
    /** A short name for logs and metrics (a table name), never a value. */
    val name: String

    /** Up to [limit] rows after [after] (null: from the start) whose key id is not [activeKeyId], in walk order. */
    fun due(
        activeKeyId: String,
        after: R?,
        limit: Int,
    ): List<R>

    /** Opens [row] and seals it again with [activeKeyId], only if it is unchanged since [due] read it (compare-and-set). */
    fun reseal(
        row: R,
        activeKeyId: String,
    ): ResealOutcome

    /** How many rows each key id seals now (ids and counts only). */
    fun usage(): Map<String, Long>
}

/** The rows of one source per key id, and how many are not on the active key: when that is 0 the old keys can go. */
data class KeyUsage(
    val source: String,
    val activeKeyId: String,
    val rowsByKeyId: Map<String, Long>,
) {
    /** Rows not sealed with the active key. */
    val oldRows: Long get() = rowsByKeyId.filterKeys { it != activeKeyId }.values.sum()
}

/** Receives each report of [KeyRotationJob.report] (a metric gauge in the service). */
fun interface KeyUsageSink {
    fun record(
        service: String,
        usage: List<KeyUsage>,
    )
}
