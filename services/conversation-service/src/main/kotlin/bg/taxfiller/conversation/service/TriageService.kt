package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.event.TriageFacts
import bg.taxfiller.conversation.model.BulkOutcome
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ConversationPermissions
import bg.taxfiller.conversation.model.RecordPageView
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import java.time.Instant
import java.util.UUID

/** One triage command: its key (`assign`, `wait`, `snooze`, `done`, `file`, `priority`, `to-task`) and its checked input. */
data class TriageCommand(
    val key: String,
    val input: Map<String, Any?>,
)

/** The collaborators of the commands that came after the first ones: the task request, the inbox tools (AF37) and the event recorder. */
class TriageExtras(
    val tasks: TriageTasks,
    val inbox: InboxToolsService,
    val events: ConversationEventRecorder,
)

/**
 * The triage items' commands: `assign` (also reopens a done item), `snooze`, `done`, `file` (to a client group and
 * entity, which tags the thread and its messages too), `priority` and `to-task` (done with resolution `task`, asking
 * work-service for a task through [TriageTasks]), one at a time at the version read (`If-Match`)
 * or in bulk (each item in a transaction of its own, decided on its own). A command that changes nothing keeps the
 * version. History lines name the status move and the changed fields, never a subject or an address. A change of
 * status, assignee or client group announces `conversation.triage.item_changed.v1` (AX12, ids and codes only).
 */
class TriageService(
    core: RecordCore,
    private val queries: RecordQueryService,
    private val inputs: TriageInputs,
    private val threads: ThreadTagging,
    private val guard: PermissionGuard,
    private val events: ConversationEventRecorder,
    extras: TriageExtras,
) {
    private val tasks = extras.tasks
    private val inbox = extras.inbox
    private val sealed = core.sealed
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock
    private val kind = TriageItemKind

    /** The list; `q` is a sender address, matched through its index (subjects are sealed and never searched). */
    fun list(
        caller: Caller,
        query: RecordQuery,
        overdue: Boolean = false,
    ): RecordPageView =
        queries.list(
            kind,
            caller,
            query.copy(
                filters = if (overdue) query.filters.copy(overdueBefore = inbox.overdueBefore(caller)) else query.filters,
                q = null,
                indexes =
                    query.q
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let(sealed::addressIndexes),
            ),
        )

    fun run(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        command: TriageCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            IfMatch.require(ifMatch, current.version)
            views.view(kind, caller, apply(caller, current, command))
        }

    /** `POST /v1/triage-items/bulk`: `assign`, `snooze`, `done` or `priority` on each id; the problem code when one fails. */
    fun bulk(
        caller: Caller,
        ids: List<UUID>,
        command: TriageCommand,
    ): List<BulkOutcome> {
        inputs.requireBulkAction(command.key)
        return ids.map { id ->
            try {
                transactions.inFirm(caller.firmId) {
                    val current = locked(caller, id)
                    caller.principal?.let {
                        guard.require(
                            it,
                            Permission.fromKey(ConversationPermissions.TRIAGE_MANAGE)!!,
                            ClientReferences.resourceOf(kind, current),
                        )
                    }
                    apply(caller, current, command)
                }
                BulkOutcome(id, null)
            } catch (e: ProblemException) {
                BulkOutcome(id, e.code)
            }
        }
    }

    /** Applies [command] to [current] (read for update in the caller's firm transaction). */
    fun apply(
        caller: Caller,
        current: StoredRecord,
        command: TriageCommand,
    ): StoredRecord {
        checkCommand(caller, command)
        val data = inputs.dataAfter(caller, current, command)
        val to = statusAfter(current, command)
        val titled = command.key == TriageItemKind.TO_TASK && tasks.titleOf(command.input) != null
        val changes = (MergePatch.changedFields(current.data, data) + listOfNotNull(TriageItemKind.TASK_TITLE.takeIf { titled })).sorted()
        if (to == current.status && changes.isEmpty()) {
            // AF14a: filing to the client it already has tries the thread's unplaced attachments again
            if (command.key == TriageItemKind.FILE) threads.tag(caller, current)
            return current
        }
        val now = clock.instant()
        val clientId = uuidIn(data, TriageItemKind.CLIENT_ID)
        val updated = current.copy(clientId = clientId, version = current.version + 1, status = to, data = data, updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        store.activity.add(RecordRef(caller.firmId, kind.type, current.id), historyLine(caller, current, to, now, changes))
        announce(caller, command, current, updated, changes)
        return updated
    }

    private fun checkCommand(
        caller: Caller,
        command: TriageCommand,
    ) {
        if (command.key == TriageItemKind.TO_TASK) tasks.check(command.input)
        if (command.key == TriageItemKind.WAIT) inbox.requireOn(caller.firmId)
        if (command.key == TriageItemKind.ASSIGN) assigneeOf(command)?.let { inbox.requireMember(caller, it) }
    }

    private fun statusAfter(
        current: StoredRecord,
        command: TriageCommand,
    ): String {
        val move = MOVES[command.key] ?: return current.status
        return kind.machine.targetOf(current.status, move) ?: throw TransitionNotAllowedException(current.status, command.key)
    }

    private fun historyLine(
        caller: Caller,
        current: StoredRecord,
        to: String,
        now: Instant,
        changes: List<String>,
    ): HistoryLine =
        if (to != current.status) {
            HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = to, changes = changes)
        } else {
            HistoryLine(now, caller.actorId, HistoryKind.EDITED, changes = changes)
        }

    /** The thread tag, the task request and the change event that follow a saved change, in that order. */
    private fun announce(
        caller: Caller,
        command: TriageCommand,
        current: StoredRecord,
        updated: StoredRecord,
        changes: List<String>,
    ) {
        if (command.key == TriageItemKind.FILE) threads.tag(caller, updated)
        if (command.key == TriageItemKind.TO_TASK) tasks.requested(caller, updated, command.input)
        if (updated.status != current.status || TriageItemKind.ASSIGNEE_ID in changes || TriageItemKind.CLIENT_ID in changes) {
            events.triageItemChanged(caller.eventActorId, factsOf(updated))
        }
    }

    /** The assignee a command names, or null when it names none or a malformed one (the input check answers that). */
    private fun assigneeOf(command: TriageCommand): UUID? =
        (command.input[TriageItemKind.ASSIGNEE_ID] as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    private fun locked(
        caller: Caller,
        id: UUID,
    ): StoredRecord = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()

    private companion object {
        /** The commands that move the item, and the move each makes (`to-task` closes it). */
        val MOVES =
            mapOf(
                TriageItemKind.ASSIGN to TriageItemKind.ASSIGN,
                TriageItemKind.WAIT to TriageItemKind.WAIT,
                TriageItemKind.SNOOZE to TriageItemKind.SNOOZE,
                TriageItemKind.CLOSE to TriageItemKind.CLOSE,
                TriageItemKind.TO_TASK to TriageItemKind.CLOSE,
            )
    }
}

/** What `conversation.triage.item_changed.v1` says of [item]: status, assignee and client group, ids and codes only. */
internal fun factsOf(item: StoredRecord): TriageFacts =
    TriageFacts(
        item.firmId,
        item.id,
        item.status,
        item.data
            .path(TriageItemKind.ASSIGNEE_ID)
            .takeIf { it.isTextual }
            ?.asText(),
        item.clientId,
    )
