package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.DuplicateEntryException
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.vat.BulkResult
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.EntryQuery
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.SourceDocument
import bg.taxfiller.accounting.model.vat.VatEntry
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.util.UUID

/** A new entry as it is made: what is on the document and where it comes from. */
data class NewEntry(
    val fields: EntryFields,
    val source: EntrySource,
    val document: SourceDocument? = null,
    val importId: UUID? = null,
    val needsPerson: List<String> = emptyList(),
    val status: String = EntryStatus.DRAFT,
)

/** The entries of the VAT ledgers; they change only while their month is open. */
class EntryService(
    private val store: EntryStore,
    private val periods: PeriodService,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<EntryFields>,
    private val metrics: AccountingMetrics,
) {
    fun list(
        caller: Caller,
        query: EntryQuery,
    ): PageView<VatEntry> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = store.list(viewer, query)
            val locks =
                page.rows
                    .map { it.data.periodId }
                    .distinct()
                    .associateWith { lockOf(caller, it) }
            PageView(
                page.rows.map { view(caller, it, locks[it.data.periodId]) },
                page.nextCursor,
                if (query.common.cursor == null) store.counts(viewer, query) else null,
            )
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<VatEntry> =
        support.transactions.inFirm(caller.firmId) {
            val entry = store.find(caller.firmId, id) ?: throw NotFoundException()
            view(caller, entry, lockOf(caller, entry.data.periodId))
        }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.VAT_ENTRY, id), limit, cursor)

    /** Types one entry into an open month; with a [document] it stands for that confirmed document in this ledger. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        periodId: UUID,
        fields: EntryFields,
        document: SourceDocument?,
    ): RecordView<VatEntry> {
        val checked = EntryRules.checked(fields)
        val id =
            creates.once(caller, request) {
                val period = periods.openForEntries(caller, periodId)
                support.requireOnClient(caller, AccountingPermissions.WRITE, period.clientId)
                val source = if (document == null) EntrySource.TYPED else EntrySource.DOCUMENT
                add(caller, period, listOf(NewEntry(checked, source, document))).single()
            }
        return get(caller, id)
    }

    /**
     * Adds entries to a month the caller holds open, in their transaction; returns the ids. A document stands in each
     * ledger once: 409 `duplicate_entry` when it is there already. An import gets one history line on the month, not
     * one per entry.
     */
    fun add(
        caller: Caller,
        period: Stored<VatPeriod>,
        entries: List<NewEntry>,
    ): List<UUID> {
        if (entries.isEmpty()) return emptyList()
        entries.mapNotNull { new -> new.document?.let { it.id to new.fields.ledger } }.distinct().forEach { (document, ledger) ->
            if (store.documentPosted(caller.firmId, document, ledger)) throw DuplicateEntryException()
        }
        val made = entries.map { stored(caller, period, it) }
        store.insert(made)
        made.filter { it.data.source != EntrySource.IMPORT }.forEach { support.history(RecordTypes.VAT_ENTRY, it, support.created(caller)) }
        made.groupBy { it.data.source }.forEach { (source, group) -> metrics.entriesCreated(source.key, group.size) }
        return made.map { it.id }
    }

    private fun stored(
        caller: Caller,
        period: Stored<VatPeriod>,
        new: NewEntry,
    ): Stored<VatEntry> {
        val now = support.now()
        val entry = VatEntry(period.id, new.fields, new.source, new.document, new.importId, new.needsPerson, createdBy = caller.sub)
        return Stored(UUID.randomUUID(), caller.firmId, period.clientId, period.entityId, 1, new.status, entry, now, now)
    }

    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<VatEntry> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            IfMatch.require(ifMatch, current.version)
            val merged = merge.apply(current.data.fields, patch)
            val fields = EntryRules.checked(merged.value)
            if (fields != current.data.fields) {
                val updated = save(current.copy(data = current.data.copy(fields = fields)))
                support.history(RecordTypes.VAT_ENTRY, updated, support.edited(caller, merged.changes))
            }
            get(caller, id)
        }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<VatEntry> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id)
            IfMatch.require(command.ifMatch, current.version)
            moveIn(caller, current, command.to)
            get(caller, id)
        }

    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = locked(caller, id)
        IfMatch.require(ifMatch, current.version)
        store.delete(caller.firmId, id)
        support.history(RecordTypes.VAT_ENTRY, current, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    /**
     * Does [action] (a move's key) to each of [ids] in the month and says for each how it ended; one that cannot be
     * done leaves the others alone. Entries a person must decide on are not marked ready in bulk.
     */
    fun bulk(
        caller: Caller,
        periodId: UUID,
        action: String,
        ids: List<UUID>,
    ): List<BulkResult> {
        if (action !in BULK_ACTIONS) throw ValidationFailedException("action", "invalid")
        if (ids.isEmpty() || ids.size > MAX_BULK) throw ValidationFailedException("ids", if (ids.isEmpty()) "required" else "too_many")
        return support.transactions.inFirm(caller.firmId) {
            periods.openForEntries(caller, periodId)
            ids.distinct().sorted().map { id -> bulkOne(caller, periodId, action, id) }
        }
    }

    private fun bulkOne(
        caller: Caller,
        periodId: UUID,
        action: String,
        id: UUID,
    ): BulkResult {
        val entry = store.lock(caller.firmId, id)?.takeIf { it.data.periodId == periodId } ?: return BulkResult(id, null, "not_found")
        val to = EntryStatus.MACHINE.targetOf(entry.status, action) ?: return BulkResult(id, entry.status, "transition_not_allowed")
        val problem =
            when {
                action != EntryStatus.MARK_READY -> null
                entry.data.blockedByDuplicate -> "duplicate_entry"
                entry.data.needsPerson.isNotEmpty() -> "needs_person"
                else -> null
            }
        if (problem != null) return BulkResult(id, entry.status, problem)
        return BulkResult(id, moveIn(caller, entry, to).status, null)
    }

    private fun moveIn(
        caller: Caller,
        current: Stored<VatEntry>,
        to: String,
    ): Stored<VatEntry> {
        val move = support.allowed(EntryStatus.MACHINE, current, to, current.data, caller)
        // marking it ready is the person's decision the proposal asked for
        val data = if (move.to == EntryStatus.READY) current.data.copy(needsPerson = emptyList()) else current.data
        val updated = save(current.copy(status = move.to, data = data))
        support.history(RecordTypes.VAT_ENTRY, updated, support.moved(caller, current.status, move.to))
        return updated
    }

    private fun save(changed: Stored<VatEntry>): Stored<VatEntry> {
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        store.update(next)
        return next
    }

    /** The entry locked for a change, its month held open; the month first, so two writers never wait for each other. */
    private fun locked(
        caller: Caller,
        id: UUID,
    ): Stored<VatEntry> {
        val entry = store.find(caller.firmId, id) ?: throw NotFoundException()
        periods.openForEntries(caller, entry.data.periodId)
        return store.lock(caller.firmId, id) ?: throw NotFoundException()
    }

    private fun lockOf(
        caller: Caller,
        periodId: UUID,
    ): RecordLock? = periods.view(caller, periods.read(caller, periodId)).lock

    private fun view(
        caller: Caller,
        entry: Stored<VatEntry>,
        lock: RecordLock?,
    ): RecordView<VatEntry> {
        val write = lock == null && caller.may(AccountingPermissions.WRITE)
        val changes = listOf(RecordAction("edit", ActionKind.EDIT), RecordAction("delete", ActionKind.DELETE)).filter { write }
        val moves = if (lock == null) EntryStatus.MACHINE.actions(entry.status, entry.data, caller::may) else emptyList()
        return RecordView(RecordTypes.VAT_ENTRY, entry, EntryStatus.MACHINE.status(entry.status), changes + moves, lock)
    }

    companion object {
        const val MAX_BULK = 500
        val BULK_ACTIONS = setOf(EntryStatus.MARK_READY, EntryStatus.EXCLUDE, EntryStatus.MARK_DRAFT)
    }
}
