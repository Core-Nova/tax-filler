package bg.taxfiller.work.service

import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.model.BulkOutcome
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** One bulk request: the action key and its input. */
data class BulkCommand(
    val ids: List<UUID>,
    val action: String,
    val input: Map<String, Any?>,
)

/**
 * `POST /v1/jobs/bulk` and `/v1/tasks/bulk`: `assign` (jobs: `preparerId` and/or `reviewerId`; tasks: `assigneeId`)
 * or any move by its action key (`start`, `approve`, `done`, ...). Each record in a transaction of its own, decided on
 * its own (the write permission, then the move's), so one refused or missing record does not undo the others; its
 * problem code is its result (`not_found`, `record_locked`, `transition_not_allowed`, `reviewer_must_differ`).
 */
class BulkService(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val transitions: RecordTransitionService,
    private val guard: PermissionGuard,
    private val json: ObjectMapper,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val views = core.views

    fun run(
        kind: RecordKind,
        caller: Caller,
        command: BulkCommand,
    ): List<BulkOutcome> {
        val patch = if (command.action == ASSIGN) assignPatch(kind, command.input) else null
        return command.ids.map { id ->
            try {
                transactions.inFirm(caller.firmId) { one(kind, caller, id, patch, command) }
                BulkOutcome(id, null)
            } catch (e: ProblemException) {
                BulkOutcome(id, e.code)
            }
        }
    }

    private fun one(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        patch: ObjectNode?,
        command: BulkCommand,
    ) {
        val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
        caller.principal?.let { guard.require(it, Permission.fromKey(kind.writePermission)!!, ClientReferences.resourceOf(kind, current)) }
        if (patch != null) {
            commands.editIn(kind, caller, locked(kind, current), patch)
            return
        }
        val to =
            kind.machine.targetOf(current.status, command.action) ?: throw TransitionNotAllowedException(current.status, command.action)
        transitions.moveIn(kind, caller, current, MoveCommand(to, command.input, null))
    }

    private fun locked(
        kind: RecordKind,
        record: StoredRecord,
    ): StoredRecord {
        views.requireUnlocked(kind, record)
        return record
    }

    /** The merge patch of an `assign`: the member fields of the type, each a member id or null (unassign). */
    private fun assignPatch(
        kind: RecordKind,
        input: Map<String, Any?>,
    ): ObjectNode {
        val fields = if (kind == JobKind) listOf(JobKind.PREPARER_ID, JobKind.REVIEWER_ID) else listOf(ASSIGNEE_ID)
        val named = fields.filter { input.containsKey(it) }
        if (named.isEmpty()) throw ValidationFailedException("input.${fields.first()}", "required")
        val patch = json.createObjectNode()
        named.forEach { field ->
            val value = input[field]
            if (value == null) {
                patch.putNull(field)
            } else {
                val id = (value as? String)?.let { runCatching { UUID.fromString(it) }.getOrNull() }
                patch.put(field, id?.toString() ?: throw ValidationFailedException("input.$field", "invalid"))
            }
        }
        return patch
    }

    private companion object {
        const val ASSIGN = "assign"
        const val ASSIGNEE_ID = "assigneeId"
    }
}
