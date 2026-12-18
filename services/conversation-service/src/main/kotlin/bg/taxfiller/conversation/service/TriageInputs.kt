package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * Reads a triage command's input (from its own route or from a bulk request, where it is a free map) and says what
 * the item's `data` becomes. A wrong or missing field is 400 `validation_failed` naming `input.<field>`; a client
 * group the caller may not see is `not_found` on `input.clientId`, as if it did not exist.
 */
class TriageInputs(
    private val clients: ClientReferences,
    private val clock: Clock,
) {
    /** 400 unless [key] is one of the bulk actions (`assign`, `wait`, `snooze`, `done`, `priority`). */
    fun requireBulkAction(key: String) {
        if (key !in BULK) throw ValidationFailedException(ACTION, "unknown")
    }

    fun dataAfter(
        caller: Caller,
        current: StoredRecord,
        command: TriageCommand,
    ): ObjectNode {
        val data = current.data.deepCopy()
        val input = command.input
        when (command.key) {
            TriageItemKind.ASSIGN -> {
                data.put(TriageItemKind.ASSIGNEE_ID, uuid(input, TriageItemKind.ASSIGNEE_ID).toString())
                data.remove(listOf(TriageItemKind.SNOOZED_UNTIL, TriageItemKind.RESOLUTION))
            }
            TriageItemKind.WAIT -> data.remove(TriageItemKind.SNOOZED_UNTIL)
            TriageItemKind.SNOOZE -> data.put(TriageItemKind.SNOOZED_UNTIL, future(input).toString())
            TriageItemKind.CLOSE -> {
                data.put(TriageItemKind.RESOLUTION, oneOf(input, TriageItemKind.RESOLUTION, RESOLUTIONS))
                data.remove(TriageItemKind.SNOOZED_UNTIL)
            }
            TriageItemKind.FILE -> file(caller, data, input)
            TriageItemKind.PRIORITY -> data.put(TriageItemKind.PRIORITY, oneOf(input, TriageItemKind.PRIORITY, PRIORITIES))
            TriageItemKind.TO_TASK -> {
                data.put(TriageItemKind.RESOLUTION, TASK)
                data.put(TriageItemKind.TASK_ID, UUID.randomUUID().toString())
                data.remove(TriageItemKind.SNOOZED_UNTIL)
            }
            else -> throw ValidationFailedException(ACTION, "unknown")
        }
        return data
    }

    private fun file(
        caller: Caller,
        data: ObjectNode,
        input: Map<String, Any?>,
    ) {
        val clientId = uuid(input, TriageItemKind.CLIENT_ID)
        clients.requireClient(caller, clientId, ConversationPermissions.TRIAGE_MANAGE, "$INPUT.${TriageItemKind.CLIENT_ID}")
        data.put(TriageItemKind.CLIENT_ID, clientId.toString())
        val entityId = if (input[TriageItemKind.ENTITY_ID] == null) null else uuid(input, TriageItemKind.ENTITY_ID)
        if (entityId == null) data.remove(TriageItemKind.ENTITY_ID) else data.put(TriageItemKind.ENTITY_ID, entityId.toString())
    }

    private fun uuid(
        input: Map<String, Any?>,
        field: String,
    ): UUID {
        val value = input[field] ?: throw ValidationFailedException("$INPUT.$field", "required")
        return (value as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            ?: throw ValidationFailedException("$INPUT.$field", "invalid")
    }

    private fun future(input: Map<String, Any?>): Instant {
        val value = input[UNTIL] ?: throw ValidationFailedException("$INPUT.$UNTIL", "required")
        val until =
            try {
                Instant.parse(value as? String ?: throw ValidationFailedException("$INPUT.$UNTIL", "invalid"))
            } catch (_: DateTimeParseException) {
                throw ValidationFailedException("$INPUT.$UNTIL", "invalid")
            }
        if (!until.isAfter(clock.instant())) throw ValidationFailedException("$INPUT.$UNTIL", "not_in_future")
        return until
    }

    private fun oneOf(
        input: Map<String, Any?>,
        field: String,
        allowed: Set<String>,
    ): String {
        val value = input[field] ?: throw ValidationFailedException("$INPUT.$field", "required")
        return (value as? String)?.takeIf { it in allowed } ?: throw ValidationFailedException("$INPUT.$field", "invalid")
    }

    private companion object {
        const val INPUT = "input"
        const val ACTION = "action"
        const val UNTIL = "until"
        const val TASK = "task"
        val BULK = setOf(TriageItemKind.ASSIGN, TriageItemKind.WAIT, TriageItemKind.SNOOZE, TriageItemKind.CLOSE, TriageItemKind.PRIORITY)
        val RESOLUTIONS = setOf("replied", "task", "filed", "archived")
        val PRIORITIES = setOf("normal", "urgent")
    }
}
