package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.ActiveFirmSource
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.Subject
import java.util.UUID

/** The client group of one record of a type, or null when the firm has no such record; in the firm's transaction. */
fun interface ClientLookup {
    fun clientOf(
        firmId: UUID,
        id: UUID,
    ): UUID?
}

/**
 * Finds the record of a `/{id}` route for the check before the handler: looked up in the caller's active firm only
 * (bound for row-level security), so another firm's record does not exist (404). The resource carries the record's
 * client group, so the decision function hides a restricted client's books from people not assigned to it (404 too).
 * [clients] looks in the table of each record type.
 */
class RecordAccessService(
    private val clients: Map<String, ClientLookup>,
    private val transactions: FirmTransactions,
    private val activeFirm: ActiveFirmSource,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        val recordId = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        val firm = activeFirm.current() ?: return null
        val client = transactions.inFirm(firm) { clientOf(type, firm, recordId) } ?: return null
        return OwnedResource(Resource(type, id, owner = null, firm = firm.toString(), client = client.toString()))
    }

    private fun clientOf(
        type: String,
        firm: UUID,
        id: UUID,
    ): UUID? = clients[type]?.clientOf(firm, id)

    /** A record missing here was looked up in the caller's active firm: its decision record names that firm. */
    override fun firmOfMissing(subject: Subject): String? = activeFirm.current()?.toString()
}
