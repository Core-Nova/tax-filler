package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.RecordReader
import bg.taxfiller.records.DuplicateRecordException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.Locale
import java.util.UUID

/**
 * Mailboxes: the address is kept in lower case and is unique in the firm (409 `duplicate`); it no longer changes once
 * the mailbox is live or paused (`immutable`). A personal mailbox names its owner. A mailbox belongs to no client
 * group. The inbound token is made by [MailboxService] on create; deleting the mailbox revokes it (the token rows go
 * with the mailbox).
 */
class MailboxRules(
    private val reader: RecordReader,
) : RecordRules {
    override val type = MailboxKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val address =
            data
                .path(MailboxKind.ADDRESS)
                .asText("")
                .trim()
                .lowercase(Locale.ROOT)
        data.put(MailboxKind.ADDRESS, address)
        val before = draft.before
        if (before != null && before.data.path(MailboxKind.ADDRESS).asText() != address && before.status in FIXED) {
            throw ValidationFailedException(MailboxKind.ADDRESS, "immutable")
        }
        if (data.path(MailboxKind.KIND).asText() == PERSONAL && !data.path(MailboxKind.OWNER_ID).isTextual) {
            throw ValidationFailedException(MailboxKind.OWNER_ID, "required")
        }
        val taken = reader.withField(RecordTables.MAILBOX, draft.caller.firmId, MailboxKind.ADDRESS, address).any { it.id != draft.id }
        if (taken) throw DuplicateRecordException()
        return data
    }

    override fun clientIdOf(draft: Draft): UUID? = null

    private companion object {
        const val PERSONAL = "personal"
        val FIXED = setOf(MailboxKind.LIVE, MailboxKind.PAUSED)
    }
}
