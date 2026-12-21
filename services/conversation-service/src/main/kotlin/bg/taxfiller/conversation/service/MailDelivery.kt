package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.OutgoingMail
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode

/**
 * Hands a firm e-mail to the [MailSender], from the firm's own mailbox (`mailboxId`). A mail goes out only when its
 * mailbox is live and its subject and body hold no placeholder left from the template; otherwise 400 naming the field
 * (`required`, `not_found`, `not_live`, `placeholder_left`). Runs inside the firm transaction of the change, as its last
 * step: when the mail server refuses (503 `mail_unavailable`) the change rolls back. The provider's id of the sent
 * message is kept ([SentMailLog]) for its delivery events (AX08). Never logs a recipient or text.
 */
class MailDelivery(
    private val store: RecordStore,
    private val sealed: SealedFields,
    private val sender: MailSender,
    private val messageIdDomain: String,
    private val steps: OutboundSteps = OutboundSteps(),
) {
    /** Why [mail] cannot be sent now (none when it can). */
    fun problems(mail: StoredRecord): List<FieldProblem> {
        val opened = opened(mail)
        val mailboxProblem = mailboxOf(opened).second
        val text =
            listOf(MailKind.SUBJECT, MailKind.BODY).mapNotNull { field ->
                val value = opened.data.path(field).asText("")
                when {
                    value.isBlank() -> FieldProblem(field, "required")
                    Placeholders.left(value) -> FieldProblem(field, "placeholder_left")
                    else -> null
                }
            }
        val to = if (addresses(opened.data, MailKind.TO).isEmpty()) listOf(FieldProblem(MailKind.TO, "required")) else emptyList()
        return listOfNotNull(mailboxProblem) + to + text
    }

    /**
     * Sends [mail] now and keeps the provider's id, or fails with 400 ([problems]) or 503 `mail_unavailable`. Used where
     * the hand-over is the last step of a change that has no claim of its own (the resend of a bounced mail); a first
     * send goes through [handOver] and [keep] with a committed claim in between (`MailSendService`).
     */
    fun deliver(mail: StoredRecord) = keep(mail, handOver(mail))

    /**
     * Hands [mail] to the mail server and answers the provider's id; writes nothing. Fails with 400 ([problems]) or 503
     * `mail_unavailable`, both before the server accepted it. Once it returns, the mail is out: never call it again for
     * the same send.
     */
    fun handOver(mail: StoredRecord): String {
        val problems = problems(mail)
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        val opened = opened(mail)
        val mailbox = mailboxOf(opened).first!!
        val base =
            OutgoingMail(
                messageId = "<${mail.id}@$messageIdDomain>",
                from = mailbox.data.path(MailboxKind.ADDRESS).asText(),
                to = addresses(opened.data, MailKind.TO),
                cc = addresses(opened.data, MailKind.CC),
                subject = opened.data.path(MailKind.SUBJECT).asText(),
                body = opened.data.path(MailKind.BODY).asText(),
            )
        return sender.send(steps.envelope.dress(opened, base))
    }

    /** Keeps the provider's id of [mail] for its delivery events (in the firm's transaction). */
    fun keep(
        mail: StoredRecord,
        providerId: String,
    ) = steps.sentLog.sent(mail, providerId)

    private fun opened(mail: StoredRecord): StoredRecord = sealed.reveal(MailKind, listOf(mail)).first()

    private fun mailboxOf(mail: StoredRecord): Pair<StoredRecord?, FieldProblem?> {
        val id = uuidIn(mail.data, MailKind.MAILBOX_ID) ?: return null to FieldProblem(MailKind.MAILBOX_ID, "required")
        val mailbox =
            store.reader.find(RecordTables.MAILBOX, mail.firmId, id)?.let(store.rows::toModel)
                ?: return null to FieldProblem(MailKind.MAILBOX_ID, "not_found")
        if (mailbox.status != MailboxKind.LIVE) return mailbox to FieldProblem(MailKind.MAILBOX_ID, "not_live")
        return mailbox to null
    }

    private fun addresses(
        data: JsonNode,
        field: String,
    ): List<String> = data.path(field).map { it.asText() }.filter { it.isNotBlank() }
}

/** Around the hand-over of a mail: the AF14 envelope before it (none by default) and the AX08 provider id kept after it. */
data class OutboundSteps(
    /** AF14: firm address, reply address and thread headers (flag `firm.mail`). */
    val envelope: OutboundEnvelope = OutboundEnvelope.NONE,
    /** AX08: where the provider's id of each sent mail is kept, so its delivery events find it. */
    val sentLog: SentMailLog = SentMailLog.NONE,
)

/** Keeps the provider's id of a mail just handed over (in its firm transaction), for the delivery events (AX08). */
fun interface SentMailLog {
    fun sent(
        mail: StoredRecord,
        providerMessageId: String,
    )

    companion object {
        val NONE = SentMailLog { _, _ -> }
    }
}
