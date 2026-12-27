package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.FieldProblem
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Transition
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.web.authz.PermissionGuard
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** A move a caller asks for: the target status, the fields the action wants and the version they read. */
data class MoveCommand(
    val to: String,
    val input: Map<String, String?>,
    val ifMatch: String?,
)

/** A record as the decision function sees it. */
fun <T> Stored<T>.resource(type: String): Resource =
    Resource(type, id.toString(), owner = null, firm = firmId.toString(), client = clientId.toString())

/** What every record service of this service does the same way: the transaction, the clock, history and permissions. */
class RecordSupport(
    val transactions: FirmTransactions,
    val clock: Clock,
    private val activity: ActivityLog,
    private val guard: PermissionGuard,
) {
    fun now(): Instant = clock.instant()

    /** One history line of a record, in the transaction of the change. */
    fun <T> history(
        type: String,
        record: Stored<T>,
        line: HistoryLine,
    ) = activity.add(RecordRef(record.firmId, type, record.id), line)

    /** One history line of a record that is no longer there. */
    fun line(
        ref: RecordRef,
        line: HistoryLine,
    ) = activity.add(ref, line)

    fun historyPage(
        ref: RecordRef,
        limit: Int,
        cursor: String?,
    ): HistoryPage = transactions.inFirm(ref.firmId) { activity.page(ref, cursor, limit) }

    fun created(
        caller: Caller,
        note: String? = null,
    ) = HistoryLine(now(), caller.actorId, HistoryKind.CREATED, note = note)

    fun edited(
        caller: Caller,
        changes: List<String>,
    ) = HistoryLine(now(), caller.actorId, HistoryKind.EDITED, changes = changes)

    fun moved(
        caller: Caller,
        from: String,
        to: String,
        note: String? = null,
    ) = HistoryLine(now(), caller.actorId, HistoryKind.TRANSITION, from = from, to = to, note = note)

    /** Finds the move of [machine] from the record's status and checks its permission on the record. */
    fun <C, T> allowed(
        machine: StateMachine<C>,
        record: Stored<T>,
        to: String,
        context: C,
        caller: Caller,
    ): Transition<C> {
        val move = machine.move(record.status, to, context)
        caller.principal?.let { guard.require(it, Permission.fromKey(move.permission)!!, record.resource(machine.type)) }
        return move
    }

    /** Fails unless [caller] holds [permission] on a record of client group [clientId] of their firm. */
    fun requireOnClient(
        caller: Caller,
        permission: String,
        clientId: UUID,
    ) {
        requireOn(caller, permission, CLIENT, clientId, clientId)
    }

    /**
     * Fails unless [caller] holds [permission] on the record [id] of [type] of client group [clientId]. The decision
     * record names that record: reading one person's pay out of a month leaves a trace of whose it was.
     */
    fun requireOn(
        caller: Caller,
        permission: String,
        type: String,
        id: UUID,
        clientId: UUID,
    ) {
        val resource = Resource(type, id.toString(), owner = null, firm = caller.firmId.toString(), client = clientId.toString())
        caller.principal?.let { guard.require(it, Permission.fromKey(permission)!!, resource) }
    }

    private companion object {
        const val CLIENT = "client"
    }
}

/** Collects the refused fields of one request, so a person sees them all at once. */
class FieldErrors {
    private val found = mutableListOf<FieldProblem>()

    fun add(
        field: String,
        code: String,
    ) {
        found += FieldProblem(field, code)
    }

    /** Adds [code] for [field] unless [ok]. */
    fun require(
        ok: Boolean,
        field: String,
        code: String,
    ) {
        if (!ok) add(field, code)
    }

    fun throwIfAny() {
        if (found.isNotEmpty()) throw ValidationFailedException(found.distinct())
    }
}
