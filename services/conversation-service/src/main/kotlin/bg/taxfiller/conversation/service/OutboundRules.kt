package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.DeliveryPrecedence
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.RecordChange
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.SendNotSettledException
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TemplateKind
import bg.taxfiller.conversation.model.TransitionContext
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.repository.ClaimState
import bg.taxfiller.conversation.repository.MailSendClaims
import bg.taxfiller.conversation.repository.RecordReader
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** The `{{name}}` placeholders of templates and of the mail made from them. */
object Placeholders {
    private val PATTERN = Regex("\\{\\{\\s*([a-z][a-z0-9_]{0,39})\\s*}}")

    /** The placeholder names of [text], in order of first use. */
    fun names(text: String?): List<String> =
        text
            ?.let {
                PATTERN
                    .findAll(it)
                    .map { m -> m.groupValues[1] }
                    .distinct()
                    .toList()
            }.orEmpty()

    /** [text] with the placeholders [values] names replaced; the others are left for the author. */
    fun fill(
        text: String,
        values: Map<String, String>,
    ): String = PATTERN.replace(text) { m -> values[m.groupValues[1]] ?: m.value }

    /** Whether [text] still holds a placeholder (a mail is not sent like that). */
    fun left(text: String?): Boolean = text != null && PATTERN.containsMatchIn(text)
}

/**
 * Templates and snippets: a snippet has no subject (`not_allowed`); `variables` are the placeholders the subject and
 * body use, kept by the server. A template belongs to no client group. Only a draft is deleted; a published one is
 * archived instead (409 `delete_not_allowed`, `published`).
 */
class TemplateRules : RecordRules {
    override val type = TemplateKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val subject = data.path(TemplateKind.SUBJECT).takeIf { it.isTextual }?.asText()
        if (data.path(TemplateKind.KIND).asText() == TemplateKind.SNIPPET && subject != null) {
            throw ValidationFailedException(TemplateKind.SUBJECT, "not_allowed")
        }
        val variables = (Placeholders.names(subject) + Placeholders.names(data.path(TemplateKind.BODY).asText(""))).distinct()
        data.putArray(TemplateKind.VARIABLES).apply { variables.forEach(::add) }
        return data
    }

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun deleteBlocker(record: StoredRecord): String? = if (record.status == TemplateKind.DRAFT) null else PUBLISHED

    private companion object {
        const val PUBLISHED = "published"
    }
}

/**
 * Firm e-mail: its client group is decided on create (`mail.send`; a hidden restricted client is 400 `not_found` on
 * `clientId`) and never changes; a reply's thread is a thread of the same client group (`not_thread_client`); the
 * mailbox is one of the firm's; the template it was made from never changes. Subject and body are required once the
 * template filled them. The author is the creator. `q` matches the whole subject through `subjectIndex`. A bounced mail
 * that is resent goes out again in the move's transaction, with its delivery fields (AX08) cleared. A mail in
 * `send_check` is settled by a member: `confirm_sent` (it went out: `sent`, `sentAt` now) or `confirm_not_sent` (back to
 * `draft`, to send again). `confirm_not_sent` is refused while the hand-over may still be running (409 `send_in_progress`,
 * the claim is younger than the grace of [SendSettlement]) and once the mail server accepted the mail (409 `send_accepted`).
 */
class MailRules(
    private val reader: RecordReader,
    private val clients: ClientReferences,
    private val sealed: SealedFields,
    private val delivery: MailDelivery,
    private val settlement: SendSettlement,
) : RecordRules {
    private val clock get() = settlement.clock

    override val type = MailKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val before = draft.before
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(before, clientId)
        if (before == null) clients.requireClient(draft.caller, clientId, ConversationPermissions.MAIL_SEND)
        if (before != null && uuidIn(before.data, MailKind.TEMPLATE_ID) != uuidIn(data, MailKind.TEMPLATE_ID)) {
            throw ValidationFailedException(MailKind.TEMPLATE_ID, "immutable")
        }
        checkReferences(draft, data, clientId)
        listOf(MailKind.SUBJECT, MailKind.BODY).forEach { field ->
            if (data.path(field).asText("").isBlank()) throw ValidationFailedException(field, "required")
        }
        data.put(MailKind.SUBJECT_INDEX, sealed.textIndex(data.path(MailKind.SUBJECT).asText()))
        data.put(MailKind.AUTHOR_ID, before?.data?.path(MailKind.AUTHOR_ID)?.asText() ?: draft.caller.sub)
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.key == MailKind.RESEND) {
            data.put(MailKind.SENT_AT, clock.instant().toString())
            data.remove(DeliveryPrecedence.FIELDS)
        }
        if (move.key == MailKind.CONFIRM_SENT) {
            data.put(MailKind.SENT_AT, clock.instant().toString())
            data.remove(MailKind.SEND_AT)
        }
        if (move.key == MailKind.CONFIRM_NOT_SENT) {
            settlement.requireNotSent(context.record)
            data.remove(MailKind.SEND_AT)
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val before = change.before ?: return
        val after = change.after ?: return
        if (before.status == MailKind.BOUNCED && after.status == MailKind.SENT) delivery.deliver(after)
        if (before.status != MailKind.SEND_CHECK) return
        if (after.status == MailKind.SENT) settlement.confirmedSent(after)
        if (after.status == MailKind.DRAFT) settlement.confirmedNotSent(after)
    }

    private fun checkReferences(
        draft: Draft,
        data: ObjectNode,
        clientId: UUID,
    ) {
        val firmId = draft.caller.firmId
        val threadId = uuidIn(data, MailKind.THREAD_ID)
        if (threadId != null && threadId != draft.before?.let { uuidIn(it.data, MailKind.THREAD_ID) }) {
            val thread =
                reader.find(RecordTables.THREAD, firmId, threadId) ?: throw ValidationFailedException(MailKind.THREAD_ID, NOT_FOUND)
            if (thread.clientId != clientId) throw ValidationFailedException(MailKind.THREAD_ID, "not_thread_client")
        }
        val mailboxId = uuidIn(data, MailKind.MAILBOX_ID)
        if (mailboxId != null && reader.find(RecordTables.MAILBOX, firmId, mailboxId) == null) {
            throw ValidationFailedException(MailKind.MAILBOX_ID, NOT_FOUND)
        }
    }

    private companion object {
        const val NOT_FOUND = "not_found"
    }
}

/**
 * What settling a mail left in `send_check` needs (AX08): its claim, the clock and how long a hand-over may still be
 * running ([grace], `taxfiller.conversation.mail.send-grace-seconds`).
 */
class SendSettlement(
    private val claims: MailSendClaims,
    val clock: Clock,
    private val grace: Duration,
) {
    /** 409 `send_accepted` when the mail server took the mail, 409 `send_in_progress` while its hand-over may still run. */
    fun requireNotSent(mail: StoredRecord) {
        val claim = claims.find(mail.firmId, mail.id) ?: return
        if (claim.state == ClaimState.ACCEPTED) throw SendNotSettledException("send_accepted")
        if (claim.claimedAt.plus(grace).isAfter(clock.instant())) throw SendNotSettledException("send_in_progress")
    }

    fun confirmedSent(mail: StoredRecord) = claims.settled(mail.firmId, mail.id, clock.instant())

    fun confirmedNotSent(mail: StoredRecord) = claims.forget(mail.firmId, mail.id)
}
