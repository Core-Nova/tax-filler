package bg.taxfiller.conversation.event

import bg.taxfiller.conversation.model.FeedbackFacts
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.FeedbackRated
import bg.taxfiller.messaging.MessageReceived
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.ReplySent
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.TriageItemChanged
import bg.taxfiller.messaging.TriageItemCreated
import bg.taxfiller.messaging.WorkEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What a received message names: its firm, thread, client group (null while not filed) and channel code. */
data class MessageFacts(
    val firmId: UUID,
    val messageId: UUID,
    val threadId: UUID,
    val clientId: UUID?,
    val channel: String,
)

/** What `conversation.triage.item_changed.v1` names: the item's status, assignee (account id) and client group after a change. */
data class TriageFacts(
    val firmId: UUID,
    val itemId: UUID,
    val status: String,
    val assigneeId: String?,
    val clientId: UUID?,
)

/**
 * A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only.
 * [recipientAudience] (V27, `member` or `contact`) is the one audience of all the recipients and must be the key's.
 */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    val recipientAudience: String? = null,
)

/**
 * A `work.create_task` command: task [taskId] (chosen here, kept on the triage item) for the record [sourceRef]
 * (`conversation:triage-item:{id}`). The title stays sealed here; ids, codes and a date only. [assigneeChosen]: a person
 * decided the assignee, so work-service keeps it even when that member is away.
 */
data class TaskCommand(
    val firmId: UUID,
    val taskId: UUID,
    val sourceRef: String,
    val clientId: UUID?,
    val entityId: UUID?,
    val assigneeId: UUID?,
    val due: LocalDate?,
    val assigneeChosen: Boolean,
)

/**
 * One record the firm search (AX12) may find: its type (`thread`), id, client group and state code, and a neutral
 * [label] (upserted only). Never a subject, an address or a text: those are sealed here.
 */
data class SearchDocFacts(
    val docType: String,
    val docId: UUID,
    val clientId: UUID?,
    val state: String?,
    val label: String?,
)

/**
 * Records conversation-service's events in the caller's transaction through its outbox; the relay publishes them with
 * the event id as the message id. Ids and channel codes only: never an address, a subject or message text. [actorId]
 * is the member who acted (token `act.sub`, else `sub`), or null when the system did (inbound mail).
 */
interface ConversationEventRecorder {
    fun triageItemCreated(
        actorId: String?,
        firmId: UUID,
        itemId: UUID,
        channel: String,
    )

    /** `conversation.triage.item_changed.v1` (AX12): a command or the snooze sweep changed the item's status, assignee or client group. */
    fun triageItemChanged(
        actorId: String?,
        item: TriageFacts,
    )

    fun messageReceived(
        actorId: String?,
        message: MessageFacts,
    )

    /** `conversation.reply.sent.v1` (AF26): member [authorId] answered the thread in chat or by e-mail (ids only). */
    fun replySent(
        actorId: String?,
        message: MessageFacts,
        authorId: String,
    )

    /** The command `notify.requested` (a member was mentioned in a comment, a member wrote in a client's chat). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    )

    /** The command `work.create_task` (a triage item became a task). */
    fun taskRequested(
        actorId: String?,
        command: TaskCommand,
    )

    /** `search.doc.upserted.v1` (AX12): what a record is called now, a neutral label only. */
    fun searchDocUpserted(
        actorId: String?,
        firmId: UUID,
        doc: SearchDocFacts,
    )

    /** `search.doc.removed.v1`: the record is gone, the search forgets it. */
    fun searchDocRemoved(
        actorId: String?,
        firmId: UUID,
        doc: SearchDocFacts,
    )

    /** `conversation.feedback.rated.v1` (AF43): a contact rated, or changed the rating; the score only, never the comment. */
    fun feedbackRated(
        actorId: String?,
        rated: FeedbackFacts,
        at: Instant,
    )
}

class OutboxConversationEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : ConversationEventRecorder {
    override fun triageItemCreated(
        actorId: String?,
        firmId: UUID,
        itemId: UUID,
        channel: String,
    ) {
        val id = UUID.randomUUID()
        add(id, ConversationEvents.TRIAGE_ITEM_CREATED, TriageItemCreated(id, clock.instant(), firmId, actorId, itemId, channel))
    }

    override fun triageItemChanged(
        actorId: String?,
        item: TriageFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = TriageItemChanged(id, clock.instant(), item.firmId, actorId, item.itemId, item.status, item.assigneeId, item.clientId)
        add(id, ConversationEvents.TRIAGE_ITEM_CHANGED, payload)
    }

    override fun messageReceived(
        actorId: String?,
        message: MessageFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            MessageReceived(
                id,
                clock.instant(),
                message.firmId,
                actorId,
                message.messageId,
                message.threadId,
                message.clientId,
                message.channel,
            )
        add(id, ConversationEvents.MESSAGE_RECEIVED, payload)
    }

    override fun replySent(
        actorId: String?,
        message: MessageFacts,
        authorId: String,
    ) {
        val id = UUID.randomUUID()
        val payload =
            ReplySent(
                id,
                clock.instant(),
                message.firmId,
                actorId,
                message.messageId,
                message.threadId,
                message.clientId,
                authorId,
                message.channel,
            )
        add(id, ConversationEvents.REPLY_SENT, payload)
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            NotifyRequested(
                id,
                clock.instant(),
                command.firmId,
                actorId,
                command.eventKey,
                command.recipientIds,
                command.refs,
                command.recipientAudience,
            )
        add(id, NotifyContract.REQUESTED, payload)
    }

    override fun taskRequested(
        actorId: String?,
        command: TaskCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            CreateTask(
                id,
                clock.instant(),
                command.firmId,
                actorId,
                command.taskId,
                TRIAGE,
                command.sourceRef,
                command.clientId,
                command.entityId,
                command.assigneeId,
                command.due,
                command.assigneeChosen,
            )
        add(id, WorkEvents.CREATE_TASK, payload)
    }

    override fun feedbackRated(
        actorId: String?,
        rated: FeedbackFacts,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        val f = rated.feedback
        val payload = FeedbackRated(id, at, f.firmId, actorId, f.id, f.kind, f.subjectId, f.clientId, f.memberSub, rated.score)
        add(id, ConversationEvents.FEEDBACK_RATED, payload)
    }

    override fun searchDocUpserted(
        actorId: String?,
        firmId: UUID,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_UPSERTED, actorId, firmId, doc)

    override fun searchDocRemoved(
        actorId: String?,
        firmId: UUID,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_REMOVED, actorId, firmId, doc.copy(label = null))

    private fun searchDoc(
        subject: String,
        actorId: String?,
        firmId: UUID,
        doc: SearchDocFacts,
    ) {
        val id = UUID.randomUUID()
        add(id, subject, SearchDocChanged(id, clock.instant(), firmId, actorId, doc.docType, doc.docId, doc.clientId, doc.state, doc.label))
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())

    private companion object {
        const val TRIAGE = "triage"
    }
}
