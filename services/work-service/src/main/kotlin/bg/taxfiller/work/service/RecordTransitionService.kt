package bg.taxfiller.work.service

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import java.util.UUID

/**
 * The target status of a move and the fields its action asks for. [overLock] lets the system make a move the record's
 * own lock would refuse (a filed job becomes invoiced when billing issues its invoice).
 */
data class MoveCommand(
    val to: String,
    val input: Map<String, Any?>,
    val ifMatch: String?,
    val overLock: Boolean = false,
)

/**
 * Moves a record along its state machine: the version read (`If-Match`), the lock (409 `record_locked`), the move
 * itself (409 `transition_not_allowed`), its guard and permission (403, e.g. `reviewer_must_differ`), then the type's
 * rules, a history line and the type's events in one transaction.
 */
class RecordTransitionService(
    core: RecordCore,
    private val guard: PermissionGuard,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val rules = core.rules
    private val views = core.views
    private val clock = core.clock

    fun move(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(command.ifMatch, current.version)
            views.view(kind, caller, moveIn(kind, caller, current, command))
        }

    /** Moves [current] (already read for update in the caller's firm transaction): bulk actions use it too. */
    fun moveIn(
        kind: RecordKind,
        caller: Caller,
        current: StoredRecord,
        command: MoveCommand,
    ): StoredRecord {
        if (!kind.movesWhenLocked && !command.overLock) views.requireUnlocked(kind, current)
        val context = TransitionContext(caller, current, command.input)
        val move = kind.machine.move(current.status, command.to, context)
        caller.principal?.let { guard.require(it, Permission.fromKey(move.permission)!!, ClientReferences.resourceOf(kind, current)) }
        val typeRules = rules.of(kind.type)
        val now = clock.instant()
        val updated = current.copy(version = current.version + 1, status = move.to, data = typeRules.moving(context, move), updatedAt = now)
        store.writer.update(kind.table, store.rows.toRow(updated))
        val line =
            HistoryLine(
                now,
                caller.actorId,
                HistoryKind.TRANSITION,
                from = current.status,
                to = move.to,
                note = typeRules.moveNote(context),
            )
        store.activity.add(RecordRef(caller.firmId, kind.type, current.id), line)
        typeRules.saved(RecordChange(caller, current, updated))
        return updated
    }
}
