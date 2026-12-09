package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.RecordFieldNames
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/**
 * Who may read and write a thread's messages, decided in the service because the thread is named in the query or the
 * body. A firm member needs `mail.read` to read and `mail.send` to write; a client's portal contact needs `portal.read`
 * and `portal.message` on the thread's client group (the decision function's contact relationship), and sees and
 * writes only chat threads. A thread the caller may not know is 404 when read and 400 `not_found` on the field when
 * named in a body. Runs inside the caller's firm transaction.
 */
class ThreadAccess(
    private val guard: PermissionGuard,
    private val store: RecordStore,
) {
    /** The thread [threadId] if [caller] may read its messages; 404 otherwise. */
    fun readable(
        caller: Caller,
        threadId: UUID,
    ): StoredRecord {
        val thread = find(caller, threadId, forUpdate = false) ?: throw NotFoundException()
        if (caller.isContact && !isChat(thread)) throw NotFoundException()
        val principal = caller.principal ?: return thread
        guard.require(principal, permission(caller, write = false), ClientReferences.resourceOf(ThreadKind, thread))
        return thread
    }

    /** The thread [threadId], locked for this transaction, if [caller] may write to it; 400 `not_found` otherwise. */
    fun writable(
        caller: Caller,
        threadId: UUID,
    ): StoredRecord {
        val thread = find(caller, threadId, forUpdate = true)
        if (thread == null || (caller.isContact && !isChat(thread))) throw ValidationFailedException(RecordFieldNames.THREAD_ID, NOT_FOUND)
        decide(caller, ClientReferences.resourceOf(ThreadKind, thread), write = true, RecordFieldNames.THREAD_ID)
        if (thread.clientId == null) throw ValidationFailedException(RecordFieldNames.THREAD_ID, "no_client")
        return thread
    }

    /** Fails unless [caller] may read ([write] false) or write the chat of client group [clientId]. */
    fun requireClient(
        caller: Caller,
        clientId: UUID,
        write: Boolean,
    ) {
        val resource = ClientReferences.resourceOf(caller.firmId, clientId)
        if (write) {
            decide(caller, resource, write = true, RecordRules.CLIENT_ID)
        } else {
            caller.principal?.let { guard.require(it, permission(caller, write = false), resource) }
        }
    }

    /** The open chat thread of [clientId] (the oldest when there are several), or null before its first message. */
    fun chatThreadOf(
        caller: Caller,
        clientId: UUID,
    ): StoredRecord? =
        store.reader
            .withField(ThreadKind.table, caller.firmId, ThreadKind.CHANNEL, ThreadKind.CHAT)
            .map(store.rows::toModel)
            .firstOrNull { it.clientId == clientId && it.status == ThreadKind.OPEN }

    private fun find(
        caller: Caller,
        threadId: UUID,
        forUpdate: Boolean,
    ): StoredRecord? {
        val row =
            if (forUpdate) {
                store.reader.findForUpdate(ThreadKind.table, caller.firmId, threadId)
            } else {
                store.reader.find(ThreadKind.table, caller.firmId, threadId)
            }
        return row?.let(store.rows::toModel)
    }

    private fun decide(
        caller: Caller,
        resource: Resource,
        write: Boolean,
        field: String,
    ) {
        val principal = caller.principal ?: return
        val decision = guard.decide(Subjects.of(principal), listOf(permission(caller, write)), resource)
        if (decision is Decision.Deny) {
            if (decision.reason == DenyReason.NOT_FOUND) throw ValidationFailedException(field, NOT_FOUND)
            throw ForbiddenException(decision.reason.code)
        }
    }

    private fun permission(
        caller: Caller,
        write: Boolean,
    ): Permission {
        val key =
            when {
                caller.isContact && write -> ConversationPermissions.PORTAL_MESSAGE
                caller.isContact -> ConversationPermissions.PORTAL_READ
                write -> ConversationPermissions.MAIL_SEND
                else -> ConversationPermissions.MAIL_READ
            }
        return Permission.fromKey(key)!!
    }

    private fun isChat(thread: StoredRecord): Boolean = thread.data.path(ThreadKind.CHANNEL).asText() == ThreadKind.CHAT

    private companion object {
        const val NOT_FOUND = "not_found"
    }
}
