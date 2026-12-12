package bg.taxfiller.work.service

import bg.taxfiller.messaging.CreateTask
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.repository.ConsumedEvents
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode

/** The ports the factory uses besides the record commands: handled events, flags, JSON, and who covers whom. */
data class TaskFactoryPorts(
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
    val json: ObjectMapper,
    val routing: AbsenceRouting,
)

/**
 * Tasks other services ask for with `work.create_task` (conversation-service's triage `to-task`): one task with the id
 * the command names, `source` from the command, `sourceRef` the record it came from. The command carries no text, so
 * the task's title is the fixed [TITLE]; the asker keeps the real title with its record and the client shows it through
 * `sourceRef`. Handled once per firm (`consumed_event`), never twice for one task id, as the system (history `system`),
 * and not at all for a firm with `firm.work` off. An assignee who is away today gives way to their cover
 * ([AbsenceRouting]), unless a person chose them by name.
 */
class TaskFactory(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: TaskFactoryPorts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    fun fromCommand(command: CreateTask) {
        if (!ports.flags.enabled(FeatureFlags.WORK, command.firmId.toString(), emptySet())) return
        transactions.inFirm(command.firmId) {
            val first = ports.consumed.firstTime(command.firmId, command.eventId, WorkEvents.CREATE_TASK, clock.instant())
            if (first && store.reader.find(TaskKind.table, command.firmId, command.taskId) == null) {
                val data = dataOf(command)
                commands.createIn(TaskKind, Caller.system(command.firmId), data, serverData(command, data), command.taskId)
            }
        }
    }

    private fun dataOf(command: CreateTask) =
        ports.json.createObjectNode().apply {
            put(TITLE_FIELD, TITLE)
            put(SOURCE, command.source)
            command.clientId?.let { client ->
                put(RecordRules.CLIENT_ID, client.toString())
                command.entityId?.let { put(ENTITY_ID, it.toString()) }
            }
            command.assigneeId?.let { put(TaskKind.ASSIGNEE_ID, it.toString()) }
            command.due?.let { put(DUE, it.toString()) }
        }

    private fun serverData(
        command: CreateTask,
        data: ObjectNode,
    ): ObjectNode {
        val routed = if (command.assigneeChosen == true) null else ports.routing.toCover(TaskKind, command.firmId, data)
        return (routed ?: ports.json.createObjectNode()).put(TaskKind.SOURCE_REF, command.sourceRef)
    }

    companion object {
        /** The title of a task made by a command: no text crosses the event, the asker keeps the real one. */
        const val TITLE = "Task from a record"
        private const val TITLE_FIELD = "title"
        private const val SOURCE = "source"
        private const val ENTITY_ID = "entityId"
        private const val DUE = "due"
    }
}
