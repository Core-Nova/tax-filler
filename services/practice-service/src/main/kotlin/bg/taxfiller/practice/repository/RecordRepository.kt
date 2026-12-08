package bg.taxfiller.practice.repository

import bg.taxfiller.practice.entity.RecordRow
import bg.taxfiller.practice.model.RecordQuery
import java.util.UUID

/**
 * One page of a list: the contract's filters, where it starts, and whose view it is. Restricted clients are left out
 * unless [viewerSub] is assigned to them or [seeRestricted] (the caller holds `client.restricted.read`).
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

    fun byClients(
        table: String,
        firmId: UUID,
        clientIds: Collection<UUID>,
    ): List<RecordRow>

    /** Records of [table] whose `data` field [field] (one of [JdbcRecordRepository.FIELDS]) is [value]. */
    fun withField(
        table: String,
        firmId: UUID,
        field: String,
        value: String,
    ): List<RecordRow>

    /** How many records of [table] point at entity [entityId] (a contact role or a fact). */
    fun referencing(
        table: String,
        firmId: UUID,
        entityId: UUID,
    ): Int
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
