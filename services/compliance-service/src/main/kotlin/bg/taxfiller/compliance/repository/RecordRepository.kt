package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.RecordRow
import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.RecordQuery
import java.util.UUID

/**
 * One page of a list: the contract's filters, where it starts, and whose view it is. Records of restricted clients
 * are left out unless [viewerSub] is assigned to them or [seeRestricted] (the caller holds `client.restricted.read`).
 * [ownerIndexes] are the keyed indexes of `q` (an owner's whole name or identifier) under every configured key, never
 * the text itself; a record matches when its `ownerIndex` holds one of them.
 */
data class ListFilter(
    val query: RecordQuery,
    val offset: Int,
    val viewerSub: String,
    val seeRestricted: Boolean,
    val ownerIndexes: List<String>? = null,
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

    /** Records of client group [clientId] in one of [statuses] (an open AML file of the group). */
    fun ofClient(
        table: String,
        firmId: UUID,
        clientId: UUID,
        statuses: Set<String>,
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

/** The sealed personal fields of records (`sealed_content`), one row per record. */
interface SealedStore {
    fun put(row: SealedRow)

    /** Erases the sealed fields of one record (a deleted draft's answers and owners). */
    fun delete(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    )

    /** The rows of [ids] of [recordType], by record id. */
    fun find(
        firmId: UUID,
        recordType: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedRow>
}
