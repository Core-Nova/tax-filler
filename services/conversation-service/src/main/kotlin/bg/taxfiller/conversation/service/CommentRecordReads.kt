package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.ReadableRecord
import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.RecordReference
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.authz.PermissionGuard

/**
 * [RecordReads] for this service's own records (`conversation:thread:{id}`, `conversation:triage-item:{id}`): found in
 * the caller's firm and decided with `mail.read` on the record and its client group, as their own routes are.
 */
class OwnRecordReads(
    private val kinds: RecordKinds,
    private val store: RecordStore,
    private val transactions: FirmTransactions,
    private val guard: PermissionGuard,
) : RecordReads {
    override fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord? {
        val kind = kinds.of(ref.type.replace('-', '_')) ?: return null
        val record =
            transactions.inFirm(caller.firmId) { store.reader.find(kind.table, caller.firmId, ref.id) }?.let(store.rows::toModel)
                ?: return null
        val principal = caller.principal ?: return null
        val read = Permission.fromKey(ConversationPermissions.MAIL_READ)!!
        if (!guard.allows(principal, read, ClientReferences.resourceOf(kind, record))) return null
        return ReadableRecord(kind.clientOf(record))
    }
}

/** Routes a record reference to who owns it: this service's own records, or the owning service ([remote]). */
class RoutedRecordReads(
    private val own: RecordReads,
    private val remote: RecordReads,
) : RecordReads {
    override fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord? = (if (ref.service == OWN_SERVICE) own else remote).readable(caller, ref, bearerToken)

    private companion object {
        const val OWN_SERVICE = "conversation"
    }
}
