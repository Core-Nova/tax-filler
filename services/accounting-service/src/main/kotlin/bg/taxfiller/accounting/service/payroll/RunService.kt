package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.RunFigures
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.payroll.RunStatus
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.SettingService
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.requireUnlocked
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.time.YearMonth
import java.util.UUID

/** The payroll months of client employers: opened, their figures and the numbers per person entered, deleted while open. */
class RunService(
    private val sources: RunSources,
    private val rows: RunRows,
    private val support: RecordSupport,
    private val settings: SettingService,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<RunFigures>,
) {
    fun list(
        caller: Caller,
        query: ListQuery,
    ): PageView<PayrollRun> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = sources.runs.list(viewer, query)
            val counts = if (query.cursor == null) sources.runs.counts(viewer, query) else null
            PageView(page.rows.map { view(caller, rows.runs.toModel(it)) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<PayrollRun> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.PAYROLL_RUN, id), limit, cursor)

    /** Opens [month] of an entity that has an active accounting profile. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        month: YearMonth,
    ): RecordView<PayrollRun> {
        val id = creates.once(caller, request) { open(caller, entityId, month) }
        return get(caller, id)
    }

    private fun open(
        caller: Caller,
        entityId: UUID,
        month: YearMonth,
    ): UUID {
        val profile = sources.profiles.ofEntity(caller.firmId, entityId)
        if (profile == null || profile.status != ProfileStatus.ACTIVE) throw ValidationFailedException("entityId", "no_profile")
        support.requireOnClient(caller, AccountingPermissions.PAYROLL_WRITE, profile.clientId)
        val now = support.now()
        val id = UUID.randomUUID()
        val run = Stored(id, caller.firmId, profile.clientId, entityId, 1, MonthStatus.OPEN, PayrollRun(month), now, now)
        sources.runs.insert(rows.runs.toRow(run))
        support.history(RecordTypes.PAYROLL_RUN, run, support.created(caller))
        return id
    }

    /** Changes what is entered for the month as a whole (month of payment, tax paid in), while it is open. */
    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<PayrollRun> =
        support.transactions.inFirm(caller.firmId) {
            val current = openRun(caller, id, ifMatch)
            val merged = merge.apply(current.data.figures, patch)
            val figures = PayrollRules.figures(merged.value, current.data.month)
            if (figures == current.data.figures) {
                view(caller, current)
            } else {
                val updated = save(current.copy(data = current.data.copy(figures = figures)))
                support.history(RecordTypes.PAYROLL_RUN, updated, support.edited(caller, merged.changes))
                view(caller, updated)
            }
        }

    /** Stores what was entered for [contractId] in the month: a contract in force in it, while the month is open. */
    fun enter(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        contractId: UUID,
        input: RunInput,
    ): RecordView<PayrollRun> {
        val checked = PayrollRules.input(input)
        return support.transactions.inFirm(caller.firmId) {
            val current = openRun(caller, id, ifMatch)
            val row =
                sources.contracts.find(caller.firmId, contractId)?.takeIf { it.entityId == current.entityId } ?: throw NotFoundException()
            val contract = rows.contracts.plain(row)
            if (contract.data.daysIn(current.data.month) == null) throw ValidationFailedException("contractId", "outside_month")
            sources.inputs.put(caller.firmId, id, contractId, checked)
            val updated = save(current)
            support.history(RecordTypes.PAYROLL_RUN, updated, support.edited(caller, listOf("inputs")))
            view(caller, updated)
        }
    }

    /** Removes a month opened by mistake: open and never closed. What was entered and computed for it goes too. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = openRun(caller, id, ifMatch)
        if (current.data.steps.closes > 0) throw DeleteNotAllowedException("was_closed")
        sources.inputs.forgetRun(caller.firmId, id)
        sources.results.forget(current)
        sources.runs.delete(caller.firmId, id)
        support.history(RecordTypes.PAYROLL_RUN, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    /** The month or 404, in the caller's transaction. */
    fun read(
        caller: Caller,
        id: UUID,
    ): Stored<PayrollRun> = sources.runs.find(caller.firmId, id)?.let(rows.runs::toModel) ?: throw NotFoundException()

    /** The month locked for a change at the version the caller read, in the caller's transaction. */
    fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<PayrollRun> {
        val record = sources.runs.lock(caller.firmId, id)?.let(rows.runs::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    /** As [locked]; 409 `record_locked` once the month was checked. */
    fun openRun(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<PayrollRun> = locked(caller, id, ifMatch).also { requireUnlocked(RunStatus.lockOf(it)) }

    /** Stores [changed] as the next version. */
    fun save(changed: Stored<PayrollRun>): Stored<PayrollRun> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        sources.runs.update(rows.runs.toRow(next))
        return next
    }

    /** What a move of [record] is decided on, in the caller's transaction. */
    fun moveOf(
        caller: Caller,
        record: Stored<PayrollRun>,
    ) = settings.monthMove(caller, record.status, record.data.steps.checked)

    fun view(
        caller: Caller,
        record: Stored<PayrollRun>,
    ): RecordView<PayrollRun> {
        val open = record.status == MonthStatus.OPEN && caller.may(AccountingPermissions.PAYROLL_WRITE)
        val edit = RecordAction("edit", ActionKind.EDIT).takeIf { open }
        val delete = RecordAction("delete", ActionKind.DELETE).takeIf { open && record.data.steps.closes == 0 }
        val moves = RunStatus.MACHINE.actions(record.status, moveOf(caller, record), caller::may)
        return RecordView(
            RecordTypes.PAYROLL_RUN,
            record,
            RunStatus.MACHINE.status(record.status),
            listOfNotNull(edit, delete) + moves,
            RunStatus.lockOf(record),
        )
    }
}
