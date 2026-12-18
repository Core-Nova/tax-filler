package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.MatchViewer
import bg.taxfiller.billing.model.PayableInvoice
import bg.taxfiller.billing.model.StatementImport
import bg.taxfiller.billing.model.StatementMatch
import java.time.Instant
import java.util.UUID

/** Events this service's consumers took (the inbox): each is handled once per firm. */
fun interface ConsumedEvents {
    /** True the first time [eventId] is seen in [firmId] (and remembers it). */
    fun firstTime(
        firmId: UUID,
        eventId: UUID,
        subject: String,
        at: Instant,
    ): Boolean
}

/** The client group under which a firm files its own bank statements (AF41c); none stored: nothing is matched. */
interface StatementMatchingSettingsStore {
    fun ownClientId(firmId: UUID): UUID?

    fun save(
        firmId: UUID,
        ownClientId: UUID?,
        by: String,
        at: Instant,
    )
}

/** The firm's own imported statements. Every query filters by firm as well; row-level security is the second line. */
interface StatementImportStore {
    /** Stores [import] unless the file is there already; true when it was new. */
    fun insert(import: StatementImport): Boolean

    /** The import of [documentId], locked until the transaction ends when [forUpdate]. */
    fun find(
        firmId: UUID,
        documentId: UUID,
        forUpdate: Boolean,
    ): StatementImport?

    /** Newest first, at most [limit]. */
    fun list(
        firmId: UUID,
        status: String?,
        limit: Int,
    ): List<StatementImport>

    fun markProposed(
        firmId: UUID,
        documentId: UUID,
        by: String,
        at: Instant,
    )
}

/**
 * The proposals of the firm's statements. Reads leave out a match whose candidates belong to a restricted client the
 * viewer is not assigned to (unless they see restricted clients).
 */
interface StatementMatchStore {
    fun insert(match: StatementMatch)

    /** The matches of [documentId] in statement and entry order. */
    fun forDocument(
        firmId: UUID,
        documentId: UUID,
        status: String?,
        viewer: MatchViewer,
    ): List<StatementMatch>

    /** One match the viewer may see, locked until the transaction ends. */
    fun findForUpdate(
        firmId: UUID,
        id: UUID,
        viewer: MatchViewer,
    ): StatementMatch?

    /** Records the decision on [match] (its status, invoice and who decided when). */
    fun decide(match: StatementMatch)
}

/** The firm's invoices that take payments, with what is still open on each, for the matcher. */
fun interface PayableInvoiceReader {
    /** Issued, part paid and overdue invoices (never credit notes) of clients the viewer may see; at most [limit]. */
    fun payable(
        firmId: UUID,
        viewer: MatchViewer,
        limit: Int,
    ): List<PayableInvoice>
}
