package bg.taxfiller.work.service

import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.repository.ConsumedEvents
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * Tasks other services ask for with `work.create_task` (conversation-service's triage `to-task`): one task with the id
 * the command names, `source` from the command, `sourceRef` the record it came from. The command carries no text, so
 * the task's title is the fixed [TITLE]; the asker keeps the real title with its record and the client shows it through
 * `sourceRef`. Handled once per firm (`consumed_event`), never twice for one task id, as the system (history `system`),
 * and not at all for a firm with `firm.work` off.
 */
class TaskFactory(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val consumed: ConsumedEvents,
    private val flags: FeatureFlags,
    private val json: ObjectMapper,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun fromCommand(command: CreateTask) {
        if (!flags.enabled(FeatureFlags.WORK, command.firmId.toString(), emptySet())) return
        transactions.inFirm(command.firmId) {
            val first = consumed.firstTime(command.firmId, command.eventId, WorkEvents.CREATE_TASK, clock.instant())
            if (first && store.reader.find(TaskKind.table, command.firmId, command.taskId) == null) {
                commands.createIn(TaskKind, Caller.system(command.firmId), dataOf(command), serverData(command), command.taskId)
            }
        }
    }

    private fun dataOf(command: CreateTask) =
        json.createObjectNode().apply {
            put(TITLE_FIELD, TITLE)
            put(SOURCE, command.source)
            command.clientId?.let { client ->
                put(RecordRules.CLIENT_ID, client.toString())
                command.entityId?.let { put(ENTITY_ID, it.toString()) }
            }
            command.assigneeId?.let { put(ASSIGNEE_ID, it.toString()) }
            command.due?.let { put(DUE, it.toString()) }
        }

    private fun serverData(command: CreateTask) = json.createObjectNode().put(TaskKind.SOURCE_REF, command.sourceRef)

    companion object {
        /** The title of a task made by a command: no text crosses the event, the asker keeps the real one. */
        const val TITLE = "Task from a record"
        private const val TITLE_FIELD = "title"
        private const val SOURCE = "source"
        private const val ENTITY_ID = "entityId"
        private const val ASSIGNEE_ID = "assigneeId"
        private const val DUE = "due"
    }
}
