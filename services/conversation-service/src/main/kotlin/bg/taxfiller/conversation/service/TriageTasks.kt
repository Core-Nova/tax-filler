package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.TaskCommand
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.model.ValidationFailedException
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * `to-task`: the triage item asks work-service for a task (`work.create_task`) and keeps the task's id. The task id is
 * chosen here, so the item names it at once; the command carries ids, codes and the due date only. The task's title
 * is personal text: it stays on the item, sealed with its subject and sender (`taskTitle`), and the task holds a
 * reference back (`sourceRef` `conversation:triage-item:{id}`, the record reference shape of comments), so no text crosses the event. The assignee is the one
 * named, else the item's, else the caller. Only the item's is the system's choice: work-service gives that task to the
 * cover when the member is away (AF05), while a person named or taking the task themselves is kept.
 */
class TriageTasks(
    private val sealed: SealedFields,
    private val events: ConversationEventRecorder,
) {
    /** The input's title, checked (at most 200 characters), or null when none was given. */
    fun titleOf(input: Map<String, Any?>): String? {
        val value = input[TITLE] ?: return null
        val title = (value as? String)?.trim() ?: throw ValidationFailedException("$INPUT.$TITLE", "invalid")
        if (title.length > MAX_TITLE) throw ValidationFailedException("$INPUT.$TITLE", "too_long")
        return title.ifEmpty { null }
    }

    /** In the item's transaction, after [item] was stored as done: the title sealed and the command issued. */
    fun requested(
        caller: Caller,
        item: StoredRecord,
        input: Map<String, Any?>,
    ) {
        val kind = TriageItemKind
        titleOf(input)?.let { title ->
            val opened = sealed.reveal(kind, listOf(item)).first().data
            val values = kind.sealedFields.associateWith { field -> opened.path(field).takeIf { it.isTextual }?.asText() }
            sealed.seal(kind, item.firmId, item.id, values + (kind.TASK_TITLE to title))
        }
        val named = uuid(input, ASSIGNEE_ID)
        val inherited = uuidIn(item.data, kind.ASSIGNEE_ID)
        val self = caller.principal?.subject?.let(::parse)
        val command =
            TaskCommand(
                firmId = item.firmId,
                taskId = uuidIn(item.data, kind.TASK_ID)!!,
                sourceRef = "conversation:triage-item:${item.id}",
                clientId = item.clientId,
                entityId = uuidIn(item.data, kind.ENTITY_ID),
                assigneeId = named ?: inherited ?: self,
                due = date(input),
                assigneeChosen = named != null || inherited == null || inherited == self,
            )
        events.taskRequested(caller.eventActorId, command)
    }

    /** Checks the input's assignee and due date before anything is stored. */
    fun check(input: Map<String, Any?>) {
        titleOf(input)
        uuid(input, ASSIGNEE_ID)
        date(input)
    }

    private fun uuid(
        input: Map<String, Any?>,
        field: String,
    ): UUID? {
        val value = input[field] ?: return null
        return (value as? String)?.let(::parse) ?: throw ValidationFailedException("$INPUT.$field", "invalid")
    }

    private fun date(input: Map<String, Any?>): LocalDate? {
        val value = input[DUE] ?: return null
        return try {
            LocalDate.parse(value as? String ?: throw ValidationFailedException("$INPUT.$DUE", "invalid"))
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException("$INPUT.$DUE", "invalid")
        }
    }

    private fun parse(text: String): UUID? = runCatching { UUID.fromString(text) }.getOrNull()

    companion object {
        const val TITLE = "title"
        const val ASSIGNEE_ID = "assigneeId"
        const val DUE = "due"
        private const val INPUT = "input"
        private const val MAX_TITLE = 200
    }
}
