package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.ChecklistRow
import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.model.RecordQuery
import java.time.Instant
import java.util.UUID

/**
 * One page of a list: the contract's filters, where it starts, and whose view it is. Records of restricted clients
 * are left out unless [viewerSub] is assigned to them or [seeRestricted] (the caller holds `client.restricted.read`).
 */
data class ListFilter(
    val query: RecordQuery,
    val offset: Int,
    val viewerSub: String,
    val seeRestricted: Boolean,
)

/** Reads the record tables. Every query filters by firm as well; row-level security is the second line. */
interface RecordReader {
    fun find(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow?

    /** As [find], locking the row until the transaction ends (edits, moves and deletes). */
    fun findForUpdate(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow?

    /** One page plus one row more, so the caller knows whether another page follows. */
    fun page(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): List<RecordRow>

    /** Records per status for the same filter without its `status`. */
    fun counts(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Int>

    /** Records of [table] whose `data` field [field] (one of [JdbcRecordRepository.FIELDS]) is [value]. */
    fun withField(
        table: String,
        firmId: UUID,
        field: String,
        value: String,
    ): List<RecordRow>

    /** Records of [table] of client group [clientId] whose `data.items` hold an item with id [itemId]. */
    fun withItem(
        table: String,
        firmId: UUID,
        clientId: UUID,
        itemId: UUID,
    ): List<RecordRow>
}

/** Writes the record tables; the service checks the version and the lock first. */
interface RecordWriter {
    fun insert(
        table: String,
        row: RecordRow,
    )

    fun update(
        table: String,
        row: RecordRow,
    )

    fun delete(
        table: String,
        firmId: UUID,
        id: UUID,
    )
}

/** The checklists of jobs (`job_checklist`). */
interface ChecklistStore {
    fun find(
        firmId: UUID,
        jobId: UUID,
    ): ChecklistRow?

    /** As [find], locking the row until the transaction ends. */
    fun findForUpdate(
        firmId: UUID,
        jobId: UUID,
    ): ChecklistRow?

    /** Inserts or replaces the checklist of [ChecklistRow.jobId]. */
    fun save(row: ChecklistRow)
}

/** Events and commands already handled, so a redelivery changes nothing. */
interface ConsumedEvents {
    /** True the first time [eventId] is seen in [firmId] (and remembers it in the caller's transaction). */
    fun firstTime(
        firmId: UUID,
        eventId: UUID,
        subject: String,
        at: Instant,
    ): Boolean
}
