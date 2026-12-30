package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.NotVatRegisteredException
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.model.profile.VatRegistration
import bg.taxfiller.accounting.model.vat.PeriodFigures
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.repository.vat.PeriodStore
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

/** The tables a VAT month is made of. */
data class PeriodStores(
    val periods: PeriodStore,
    val profiles: ProfileStore,
    val ledgers: LedgerStore,
)

/** The JSON columns behind a VAT month and its profile. */
data class PeriodRows(
    val periods: RecordRowMapper<VatPeriod>,
    val profiles: RecordRowMapper<ProfileData>,
)

/** The VAT months of an entity: opened for a registered month, with the figures a person enters. */
class PeriodService(
    private val stores: PeriodStores,
    private val rows: PeriodRows,
    private val support: RecordSupport,
    private val settings: SettingService,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<PeriodFigures>,
) {
    fun list(
        caller: Caller,
        query: ListQuery,
    ): PageView<VatPeriod> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = stores.periods.list(viewer, query)
            PageView(
                page.rows.map { view(caller, rows.periods.toModel(it)) },
                page.nextCursor,
                if (query.cursor == null) stores.periods.counts(viewer, query) else null,
            )
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<VatPeriod> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.VAT_PERIOD, id), limit, cursor)

    /** Opens [month] of an entity that has an active profile with a VAT registration on a day of it. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        month: YearMonth,
    ): RecordView<VatPeriod> {
        val id = creates.once(caller, request) { open(caller, entityId, month) }
        return get(caller, id)
    }

    private fun open(
        caller: Caller,
        entityId: UUID,
        month: YearMonth,
    ): UUID {
        val profile = stores.profiles.ofEntity(caller.firmId, entityId)?.let(rows.profiles::toModel)
        if (profile == null || profile.status != ProfileStatus.ACTIVE) throw ValidationFailedException("entityId", "no_profile")
        support.requireOnClient(caller, AccountingPermissions.WRITE, profile.clientId)
        if (profile.data.registrationIn(month) == null) throw NotVatRegisteredException()
        val now = support.now()
        val period =
            Stored(
                UUID.randomUUID(),
                caller.firmId,
                profile.clientId,
                entityId,
                1,
                PeriodStatus.OPEN,
                VatPeriod(month),
                now,
                now,
            )
        stores.periods.insert(rows.periods.toRow(period))
        support.history(RecordTypes.VAT_PERIOD, period, support.created(caller))
        return period.id
    }

    /** Changes the cells a person enters and the credit carried from earlier months, while the month is open. */
    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<VatPeriod> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            requireUnlocked(PeriodStatus.lockOf(current))
            val before = with(current.data) { PeriodFigures(enteredCells, carriedCredit, carriedCreditMonth) }
            val merged = merge.apply(before, patch)
            val figures = merged.value
            val data =
                current.data.copy(
                    enteredCells = EntryRules.cells(figures.enteredCells),
                    carriedCredit = EntryRules.credit(figures.carriedCredit),
                    carriedCreditMonth = EntryRules.creditMonth(figures, current.data.month),
                )
            if (data == current.data) {
                view(caller, current)
            } else {
                val updated = save(current.copy(data = data))
                support.history(RecordTypes.VAT_PERIOD, updated, support.edited(caller, merged.changes))
                view(caller, updated)
            }
        }

    /** Removes a month opened by mistake: open, never closed and without entries. */
    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id, ifMatch)
        requireUnlocked(PeriodStatus.lockOf(current))
        if (current.data.closes > 0) throw DeleteNotAllowedException("was_closed")
        if (stores.ledgers.statusCounts(caller.firmId, id).isNotEmpty()) throw DeleteNotAllowedException("has_entries")
        stores.periods.delete(caller.firmId, id)
        support.history(RecordTypes.VAT_PERIOD, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    /** The month or 404, in the caller's transaction. */
    fun read(
        caller: Caller,
        id: UUID,
    ): Stored<VatPeriod> = stores.periods.find(caller.firmId, id)?.let(rows.periods::toModel) ?: throw NotFoundException()

    /** The month locked for a change at the version the caller read, in the caller's transaction. */
    fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<VatPeriod> {
        val record = stores.periods.lock(caller.firmId, id)?.let(rows.periods::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    /** The month held open while entries of it are written; 409 `record_locked` once it was checked. */
    fun openForEntries(
        caller: Caller,
        id: UUID,
    ): Stored<VatPeriod> {
        val record = stores.periods.share(caller.firmId, id)?.let(rows.periods::toModel) ?: throw NotFoundException()
        requireUnlocked(PeriodStatus.lockOf(record))
        return record
    }

    /** The VAT registration the profile names for the month, in the caller's transaction. */
    fun registrationOf(
        caller: Caller,
        period: Stored<VatPeriod>,
    ): VatRegistration? =
        stores.profiles
            .ofEntity(caller.firmId, period.entityId)
            ?.let(rows.profiles::toModel)
            ?.data
            ?.registrationIn(period.data.month)

    /** Stores [changed] as the next version. */
    fun save(changed: Stored<VatPeriod>): Stored<VatPeriod> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        stores.periods.update(rows.periods.toRow(next))
        return next
    }

    /** What a move of [record] is decided on, in the caller's transaction. */
    fun moveOf(
        caller: Caller,
        record: Stored<VatPeriod>,
    ) = settings.monthMove(caller, record.status, record.data.checked)

    fun view(
        caller: Caller,
        record: Stored<VatPeriod>,
    ): RecordView<VatPeriod> {
        val open = record.status == PeriodStatus.OPEN && caller.may(AccountingPermissions.WRITE)
        val edit = RecordAction("edit", ActionKind.EDIT).takeIf { open }
        val delete = RecordAction("delete", ActionKind.DELETE).takeIf { open && record.data.closes == 0 }
        val moves = PeriodStatus.MACHINE.actions(record.status, moveOf(caller, record), caller::may)
        return RecordView(
            RecordTypes.VAT_PERIOD,
            record,
            PeriodStatus.MACHINE.status(record.status),
            listOfNotNull(edit, delete) + moves,
            PeriodStatus.lockOf(record),
        )
    }
}
