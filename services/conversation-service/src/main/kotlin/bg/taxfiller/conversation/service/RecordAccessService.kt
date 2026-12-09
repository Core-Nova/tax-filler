package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.mapper.RecordRowMapper
import bg.taxfiller.conversation.model.ActiveFirmSource
import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.conversation.repository.RecordReader
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import java.util.UUID

/**
 * Finds the record of a `/{id}` route for the check before the handler:
 * looked up in the caller's active firm only (bound for row-level security), so another firm's record does not exist
 * (404). The resource carries the record's firm and client group, so the decision function hides a restricted client's
 * records from people not assigned to it (404 too). A record of no client (a mailbox, an item not filed yet) is a
 * plain firm record.
 */
class RecordAccessService(
    private val kinds: RecordKinds,
    private val reader: RecordReader,
    private val rows: RecordRowMapper,
    private val transactions: FirmTransactions,
    private val activeFirm: ActiveFirmSource,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        val kind = kinds.of(type) ?: return null
        val recordId = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        val firm = activeFirm.current() ?: return null
        val row = transactions.inFirm(firm) { reader.find(kind.table, firm, recordId) } ?: return null
        val record = rows.toModel(row)
        return OwnedResource(ClientReferences.resourceOf(kind, record), record)
    }
}
