package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.mapper.RecordRowMapper
import bg.taxfiller.compliance.model.ActiveFirmSource
import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.TrainingLog
import bg.taxfiller.compliance.repository.RecordReader
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.Subject
import java.util.UUID

/**
 * Finds the record of a `/{id}` route for the check before the handler: looked up in the caller's active firm only
 * (bound for row-level security), so another firm's record does not exist (404). The resource carries the record's
 * firm and client group, so the decision function hides a restricted client's files from people not assigned to it
 * (404 too). A training log entry (`training_entry`) is a plain firm resource of no client.
 */
class RecordAccessService(
    private val kinds: RecordKinds,
    private val reader: RecordReader,
    private val rows: RecordRowMapper,
    private val transactions: FirmTransactions,
    private val activeFirm: ActiveFirmSource,
    private val training: TrainingLogService,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        val recordId = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        val firm = activeFirm.current() ?: return null
        if (type == TrainingLog.TYPE) return trainingEntry(firm, recordId)
        val kind = kinds.of(type) ?: return null
        val row = transactions.inFirm(firm) { reader.find(kind.table, firm, recordId) } ?: return null
        val record = rows.toModel(row)
        return OwnedResource(ClientReferences.resourceOf(kind, record), record)
    }

    private fun trainingEntry(
        firm: UUID,
        id: UUID,
    ): OwnedResource? {
        val entry = training.find(firm, id) ?: return null
        return OwnedResource(Resource(TrainingLog.TYPE, id.toString(), owner = null, firm = firm.toString(), client = null), entry)
    }

    /** A record missing here was looked up in the caller's active firm: its decision record names that firm (AF04). */
    override fun firmOfMissing(subject: Subject): String? = activeFirm.current()?.toString()
}
