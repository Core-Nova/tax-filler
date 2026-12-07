package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.RecordView
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.requireUnlocked
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.time.Clock
import java.util.UUID

/** The target status of a move and the fields its action asks for. */
data class MoveCommand(
    val to: String,
    val input: Map<String, Any?>,
    val ifMatch: String?,
)

/**
 * Moves a record along its state machine: the version read (`If-Match`), the lock (a record locked by its own status,
 * a former client, may still make the move out of it), the move itself (409 `transition_not_allowed`), its guard and
 * permission (403), then the type's rules, a history line and the type's events in one transaction.
 */
class RecordTransitionService(
    private val store: RecordStore,
    private val transactions: FirmTransactions,
    private val rules: RecordRulesRegistry,
    private val views: RecordViews,
    private val guard: PermissionGuard,
    private val clock: Clock,
) {
    fun move(
        kind: RecordKind,
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            val current = store.reader.findForUpdate(kind.table, caller.firmId, id)?.let(store.rows::toModel) ?: throw NotFoundException()
            IfMatch.require(command.ifMatch, current.version)
            if (kind.ownLock(current) == null) requireUnlocked(views.lockOf(kind, current))
            val context = TransitionContext(caller, current, command.input)
            val move = kind.machine.move(current.status, command.to, context)
            val resource = ClientReferences.resourceOf(current.firmId, current.clientId, kind.type, current.id)
            guard.require(caller.principal, Permission.fromKey(move.permission)!!, resource)
            val typeRules = rules.of(kind.type)
            val now = clock.instant()
            val updated =
                current.copy(
                    version = current.version + 1,
                    status = move.to,
                    data = typeRules.moving(context, move),
                    updatedAt = now,
                )
            store.writer.update(kind.table, store.rows.toRow(updated))
            val line = HistoryLine(now, caller.actorId, HistoryKind.TRANSITION, from = current.status, to = move.to)
            store.activity.add(RecordRef(caller.firmId, kind.type, id), line)
            typeRules.saved(RecordChange(caller, current, updated))
            views.view(kind, caller, updated)
        }
}
