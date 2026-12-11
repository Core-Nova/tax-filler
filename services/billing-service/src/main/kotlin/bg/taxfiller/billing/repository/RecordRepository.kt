package bg.taxfiller.billing.repository

import bg.taxfiller.billing.entity.RecordRow
import bg.taxfiller.billing.model.InvoiceTotal
import bg.taxfiller.billing.model.RecordQuery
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
}

/** The totals of issued invoices by id, for the totals read endpoint (restricted clients left out as in the lists). */
fun interface InvoiceTotalsReader {
    /** Totals of the non-draft invoices among [ids]; those of restricted clients are left out unless [viewerSub] is assigned or [seeRestricted]. */
    fun totals(
        firmId: UUID,
        ids: List<UUID>,
        viewerSub: String,
        seeRestricted: Boolean,
    ): List<InvoiceTotal>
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

/** Which drafts carry a piece of extra work: one piece is billed by one invoice only. */
fun interface InvoiceLinks {
    /** The draft invoices of [firmId] with a line for [extraWorkId], other than [exceptInvoice]. */
    fun draftsCarrying(
        firmId: UUID,
        extraWorkId: UUID,
        exceptInvoice: UUID?,
    ): List<UUID>
}

/**
 * The firm's invoice number series `[verify]` against ЗДДС чл. 114: one sequence per firm for invoices and credit
 * notes, with no gaps, starting at the firm's first number (its settings, else 1). The next number is taken with the
 * series row locked in the caller's transaction, so concurrent issues wait for each other and a rolled-back issue gives
 * its number back.
 */
interface InvoiceNumberSeries {
    fun next(firmId: UUID): Long

    /** Whether the firm's series has given a number. */
    fun started(firmId: UUID): Boolean

    /** Holds the firm's series until the transaction ends, so its first number and its first issue do not cross. */
    fun lock(firmId: UUID)
}
