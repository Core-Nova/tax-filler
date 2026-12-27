package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.ActiveFirmSource
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.Subject
import java.util.UUID

/**
 * Finds the record of a `/{id}` route for the check before the handler: looked up in the caller's active firm only
 * (bound for row-level security), so another firm's record does not exist (404). The resource carries the record's
 * client group, so the decision function hides a restricted client's books from people not assigned to it (404 too).
 */
class RecordAccessService(
    private val profiles: ProfileStore,
    private val periods: PeriodStore,
    private val entries: EntryStore,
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
    ): UUID? =
        when (type) {
            RecordTypes.PROFILE -> profiles.find(firm, id)?.clientId
            RecordTypes.VAT_PERIOD -> periods.find(firm, id)?.clientId
            RecordTypes.VAT_ENTRY -> entries.find(firm, id)?.clientId
            else -> null
        }

    /** A record missing here was looked up in the caller's active firm: its decision record names that firm. */
    override fun firmOfMissing(subject: Subject): String? = activeFirm.current()?.toString()
}
