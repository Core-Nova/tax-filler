package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.model.BounceClass
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.DeliveryOutcome
import bg.taxfiller.conversation.model.DeliveryPrecedence
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailSignal
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.OutboundMessages
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** One signal for one sent mail: which, when it happened and, for a bounce, its class. */
data class MailSignalAt(
    val signal: MailSignal,
    val at: Instant,
    val bounceClass: BounceClass? = null,
)

/**
 * Applies a delivery signal to a sent firm e-mail inside its firm's transaction, as [DeliveryPrecedence] decides: a move
 * of [MailKind]'s state machine made by the system (history line `system`, allowed on the `mail_sent` lock), or a time
 * stamp, or nothing. Only the status, the time and the bounce class are kept. A move to `bounced` with class `hard`
 * makes a triage item for the firm ([BounceAttention]); nothing is resent. The whole path needs `firm.conversation`
 * and `firm.mail` on for the mail's firm.
 */
class MailDeliveryMoves(
    private val store: RecordStore,
    private val transitions: RecordTransitionService,
    private val attention: BounceAttention,
    private val flags: FeatureFlags,
) {
    /** Whether delivery status is followed for [firmId]. */
    fun on(firmId: UUID): Boolean =
        flags.enabled(FeatureFlags.CONVERSATION, firmId.toString(), emptySet()) &&
            flags.enabled(FeatureFlags.MAIL, firmId.toString(), emptySet())

    /** Applies [signal] to mail [mailId] of [firmId]; the firm's transaction must be open. Answers the mail's status after. */
    fun apply(
        firmId: UUID,
        mailId: UUID,
        signal: MailSignalAt,
    ): String? {
        val mail = store.reader.findForUpdate(MailKind.table, firmId, mailId)?.let(store.rows::toModel) ?: return null
        val delivered = mail.data.hasNonNull(DeliveryPrecedence.DELIVERED_AT)
        return when (val outcome = DeliveryPrecedence.outcome(mail.status, signal.signal, delivered)) {
            DeliveryOutcome.Ignore -> mail.status
            is DeliveryOutcome.Stamp -> stamp(mail, outcome.field, signal.at)
            is DeliveryOutcome.Move -> move(mail, outcome, signal)
        }
    }

    /** A read-only time on the mail, as the mailbox's last arrival is kept: no new version, no history line. */
    private fun stamp(
        mail: StoredRecord,
        field: String,
        at: Instant,
    ): String {
        val data = mail.data.deepCopy().put(field, at.toString())
        store.writer.update(MailKind.table, store.rows.toRow(mail.copy(data = data)))
        return mail.status
    }

    private fun move(
        mail: StoredRecord,
        outcome: DeliveryOutcome.Move,
        signal: MailSignalAt,
    ): String {
        val data = mail.data.deepCopy()
        outcome.field?.let { data.put(it, signal.at.toString()) }
        if (outcome.to == MailKind.BOUNCED) data.put(DeliveryPrecedence.BOUNCE_CLASS, (signal.bounceClass ?: BounceClass.SOFT).code)
        val system = Caller.system(mail.firmId)
        val moved = transitions.moveIn(MailKind, system, mail.copy(data = data), MoveCommand(outcome.to, emptyMap(), null))
        if (moved.status == MailKind.BOUNCED && signal.bounceClass == BounceClass.HARD) attention.hardBounce(moved)
        return moved.status
    }
}

/**
 * A hard bounce surfaces the way the firm's inbox surfaces everything that needs a person: a `new` triage item of the
 * mail's client group naming the mail (`mailId`), its mailbox and thread, and `conversation.triage.item_created.v1`
 * (channel `email`, ids only). No subject, no address, no diagnostic text. One per move to `bounced`: a repeated or
 * late event does not move the mail again, so it makes no second item.
 */
class BounceAttention(
    private val store: RecordStore,
    private val events: ConversationEventRecorder,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    fun hardBounce(mail: StoredRecord) {
        val now = clock.instant()
        val data =
            json
                .createObjectNode()
                .put(TriageItemKind.MAIL_ID, mail.id.toString())
                .put("receivedAt", now.toString())
                .put("attachmentCount", 0)
                .put(TriageItemKind.PRIORITY, "normal")
        listOf(MailKind.MAILBOX_ID, MailKind.THREAD_ID, MailKind.ENTITY_ID).forEach { field ->
            mail.data
                .path(field)
                .takeIf { it.isTextual }
                ?.let { data.put(field, it.asText()) }
        }
        mail.clientId?.let { data.put(TriageItemKind.CLIENT_ID, it.toString()) }
        val item = StoredRecord(UUID.randomUUID(), mail.firmId, mail.clientId, 1, TriageItemKind.NEW, data, now, now)
        store.writer.insert(TriageItemKind.table, store.rows.toRow(item))
        store.activity.add(
            RecordRef(mail.firmId, TriageItemKind.type, item.id),
            HistoryLine(now, Caller.system(mail.firmId).actorId, HistoryKind.CREATED),
        )
        events.triageItemCreated(null, mail.firmId, item.id, EMAIL)
    }

    private companion object {
        const val EMAIL = "email"
    }
}

/**
 * `replied` from inbound threading (AX08): when an inbound message joins a thread, the sent mail it answers is marked
 * `replied`: the one whose provider id is among the Message-IDs it answers (`In-Reply-To`, `References`), else the
 * newest sent mail of the thread (the reply address threads with no headers). Only by the state machine's `reply` move,
 * so a mail already replied (or bounced) stays as it is.
 */
class MailReplies(
    private val outbound: OutboundMessages,
    private val moves: MailDeliveryMoves,
    private val clock: Clock,
) : InboundReplies {
    override fun threaded(
        firmId: UUID,
        threadId: UUID,
        answers: List<String>,
    ) {
        if (!moves.on(firmId)) return
        val mailId = outbound.mailOf(firmId, answers) ?: outbound.newestOfThread(firmId, threadId) ?: return
        moves.apply(firmId, mailId, MailSignalAt(MailSignal.REPLIED, clock.instant()))
    }
}

/** [SentMailLog] over `outbound_message`: the provider id of each mail handed over, with its thread. */
class OutboundMailLog(
    private val outbound: OutboundMessages,
    private val clock: Clock,
) : SentMailLog {
    override fun sent(
        mail: StoredRecord,
        providerMessageId: String,
    ) {
        outbound.remember(mail.firmId, providerMessageId, mail.id, uuidIn(mail.data, MailKind.THREAD_ID), clock.instant())
    }
}
