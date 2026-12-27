package bg.taxfiller.accounting.service.corporate

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.PreviousYearOpenException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.corporate.CorporateInputs
import bg.taxfiller.accounting.model.corporate.CorporateYear
import bg.taxfiller.accounting.model.corporate.CorporateYearStatus
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.repository.corporate.CorporateYearStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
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
import java.util.UUID

/** The tables a company's tax year is read from and written to. */
data class CorporateSources(
    val years: CorporateYearStore,
    val rows: RecordRowMapper<CorporateYear>,
    val profiles: ProfileStore,
    val carry: CorporateCarry,
)

/** The company tax years of client entities: opened with what the year before left, entered, deleted while open. */
class CorporateYearService(
    private val sources: CorporateSources,
    private val support: RecordSupport,
    private val settings: SettingService,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<CorporateInputs>,
) {
    fun list(
        caller: Caller,
        query: ListQuery,
    ): PageView<CorporateYear> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = sources.years.list(viewer, query)
            val counts = if (query.cursor == null) sources.years.counts(viewer, query) else null
            PageView(page.rows.map { view(caller, sources.rows.toModel(it)) }, page.nextCursor, counts)
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<CorporateYear> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.CORPORATE_YEAR, id), limit, cursor)

    /** Opens [taxYear] of an entity that has an active accounting profile, with the registers a closed year before left. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        taxYear: Int,
    ): RecordView<CorporateYear> {
        val year = CorporateRules.taxYear(taxYear)
        val id = creates.once(caller, request) { open(caller, entityId, year) }
        return get(caller, id)
    }

    private fun open(
        caller: Caller,
        entityId: UUID,
        taxYear: Int,
    ): UUID {
        val profile = sources.profiles.ofEntity(caller.firmId, entityId)
        if (profile == null || profile.status != ProfileStatus.ACTIVE) throw ValidationFailedException("entityId", "no_profile")
        support.requireOnClient(caller, AccountingPermissions.WRITE, profile.clientId)
        val now = support.now()
        val id = UUID.randomUUID()
        val data = CorporateYear(taxYear, sources.carry.opening(caller.firmId, entityId, taxYear))
        val year = Stored(id, caller.firmId, profile.clientId, entityId, 1, MonthStatus.OPEN, data, now, now)
        sources.years.insert(sources.rows.toRow(year))
        support.history(RecordTypes.CORPORATE_YEAR, year, support.created(caller))
        return id
    }

    /** Changes what is entered for the year while it is open. */
    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<CorporateYear> =
        support.transactions.inFirm(caller.firmId) {
            val current = openYear(caller, id, ifMatch)
            val merged = merge.apply(current.data.inputs, patch)
            enter(caller, current, CorporateRules.inputs(merged.value), merged.changes)
        }

    /** Opens the year again with the registers of the last close of the year before; 409 `previous_year_open` without one. */
    fun carry(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): RecordView<CorporateYear> =
        support.transactions.inFirm(caller.firmId) {
            val current = openYear(caller, id, ifMatch)
            val registers = sources.carry.before(current) ?: throw PreviousYearOpenException()
            enter(caller, current, registers.into(current.data.inputs), REGISTERS)
        }

    /** Stores [inputs] when they are not what is there already; what was computed is then out of date. */
    private fun enter(
        caller: Caller,
        current: Stored<CorporateYear>,
        inputs: CorporateInputs,
        changes: List<String>,
    ): RecordView<CorporateYear> {
        if (inputs == current.data.inputs) return view(caller, current)
        val updated = save(current.copy(data = current.data.entered(inputs)))
        support.history(RecordTypes.CORPORATE_YEAR, updated, support.edited(caller, changes))
        return view(caller, updated)
    }

    /** Removes a year opened by mistake: open and never closed. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = openYear(caller, id, ifMatch)
        if (current.data.steps.closes > 0) throw DeleteNotAllowedException("was_closed")
        sources.years.delete(caller.firmId, id)
        support.history(RecordTypes.CORPORATE_YEAR, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    /** The year or 404, in the caller's transaction. */
    fun read(
        caller: Caller,
        id: UUID,
    ): Stored<CorporateYear> = sources.years.find(caller.firmId, id)?.let(sources.rows::toModel) ?: throw NotFoundException()

    /** The year locked for a change at the version the caller read, in the caller's transaction. */
    fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<CorporateYear> {
        val record = sources.years.lock(caller.firmId, id)?.let(sources.rows::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    /** As [locked]; 409 `record_locked` once the year was checked. */
    fun openYear(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<CorporateYear> = locked(caller, id, ifMatch).also { requireUnlocked(CorporateYearStatus.lockOf(it)) }

    /** Stores [changed] as the next version. */
    fun save(changed: Stored<CorporateYear>): Stored<CorporateYear> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        sources.years.update(sources.rows.toRow(next))
        return next
    }

    /** What a move of [record] is decided on, in the caller's transaction. */
    fun moveOf(
        caller: Caller,
        record: Stored<CorporateYear>,
    ) = settings.monthMove(caller, record.status, record.data.steps.checked)

    fun view(
        caller: Caller,
        record: Stored<CorporateYear>,
    ): RecordView<CorporateYear> {
        val open = record.status == MonthStatus.OPEN && caller.may(AccountingPermissions.WRITE)
        val edit = RecordAction("edit", ActionKind.EDIT).takeIf { open }
        val delete = RecordAction("delete", ActionKind.DELETE).takeIf { open && record.data.steps.closes == 0 }
        val moves = CorporateYearStatus.MACHINE.actions(record.status, moveOf(caller, record), caller::may)
        return RecordView(
            RecordTypes.CORPORATE_YEAR,
            record,
            CorporateYearStatus.MACHINE.status(record.status),
            listOfNotNull(edit, delete) + moves,
            CorporateYearStatus.lockOf(record),
        )
    }

    companion object {
        /** The fields of a year that come from the year before, as the history names them. */
        val REGISTERS = listOf("losses", "openDifferences", "assets")
    }
}
