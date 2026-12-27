package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EntrySettledException
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.books.EntryHeader
import bg.taxfiller.accounting.model.books.EntryInput
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.JournalEntry
import bg.taxfiller.accounting.model.books.JournalFilter
import bg.taxfiller.accounting.model.books.JournalStatus
import bg.taxfiller.accounting.repository.books.Condition
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.DeleteNotAllowedException
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.requireUnlocked
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** An entry a person types: where it belongs, what it says and whether it was typed or read from another program. */
data class TypedEntry(
    val entityId: UUID,
    val source: String,
    val input: EntryInput,
)

/** The journal as people use it: type a draft, change it, post it, take it back. */
class JournalService(
    private val store: JournalStore,
    private val journal: Journal,
    private val homes: BookHomes,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<EntryInput>,
) {
    fun list(
        caller: Caller,
        query: ListQuery,
        filter: JournalFilter,
    ): PageView<JournalEntry> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = store.list(viewer, query, conditions(filter))
            val counts = if (query.cursor == null) store.counts(viewer, query) else null
            PageView(journal.open(caller.firmId, page.rows).map { view(caller, it) }, page.nextCursor, counts)
        }

    private fun conditions(filter: JournalFilter) =
        listOf(
            Condition("t.source = :source", "source", filter.source),
            Condition("t.entry_date >= :from", "from", filter.from?.toString()),
            Condition("t.entry_date <= :to", "to", filter.to?.toString()),
            Condition(
                "exists (select 1 from journal_line l where l.firm_id = t.firm_id and l.entry_id = t.id and l.account_id = :account)",
                "account",
                filter.account,
            ),
            Condition(
                "(position(lower(:text) in lower(t.data ->> 'description')) > 0 " +
                    "or position(lower(:text) in lower(coalesce(t.data -> 'document' ->> 'number', ''))) > 0)",
                "text",
                filter.text?.trim()?.ifEmpty { null },
            ),
        )

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<JournalEntry> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    private fun read(
        caller: Caller,
        id: UUID,
    ) = journal.find(caller.firmId, id) ?: throw NotFoundException()

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.JOURNAL_ENTRY, id), limit, cursor)

    /** Stores a typed entry as a draft. */
    fun create(
        caller: Caller,
        request: CreateRequest,
        typed: TypedEntry,
    ): RecordView<JournalEntry> {
        val input = BookRules.entry(typed.input)
        if (typed.source !in EntrySources.TYPED) throw ValidationFailedException("source", "invalid")
        val id =
            creates.once(caller, request) {
                val home = homes.forWriting(caller, typed.entityId)
                val header =
                    EntryHeader(
                        entryDate = input.entryDate,
                        description = input.description,
                        document = input.document,
                        source = typed.source,
                        currency = homes.currencyOf(input.entryDate, "entryDate"),
                        createdBy = caller.sub,
                    )
                journal.insert(caller, home, JournalEntry(header, input.lines)).id
            }
        return get(caller, id)
    }

    /** Changes a draft; what a bank movement was matched with is changed by undoing the match (400 `matched`). */
    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<JournalEntry> =
        support.transactions.inFirm(caller.firmId) {
            val current = draft(caller, id, ifMatch)
            val header = current.data.header
            val lines = current.data.lines.map { it.copy(accountCode = null) }
            val merged = merge.apply(EntryInput(header.entryDate, header.description, header.document, lines), patch)
            val input = BookRules.entry(merged.value)
            if (header.source == EntrySources.BANK && input.lines != lines) throw ValidationFailedException("lines", "matched")
            val changed =
                header.copy(
                    entryDate = input.entryDate,
                    description = input.description,
                    document = input.document,
                    currency = homes.currencyOf(input.entryDate, "entryDate"),
                )
            if (changed == header && input.lines == lines) return@inFirm view(caller, current)
            val updated = journal.update(current.copy(data = JournalEntry(changed, input.lines)), header.entryDate)
            support.history(RecordTypes.JOURNAL_ENTRY, updated, support.edited(caller, merged.changes))
            view(caller, read(caller, updated.id))
        }

    /** Posts a draft: a person's decision, whoever or whatever made the draft. */
    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<JournalEntry> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            support.allowed(JournalStatus.MACHINE, current, command.to, Unit, caller)
            view(caller, read(caller, journal.post(caller, current).id))
        }

    /**
     * Takes a posted entry back with a new one dated [day] (the entry's own day when null); the answer is the new one. The
     * entry of a bank movement goes back by undoing its match, so the movement is free again (409 `entry_settled`).
     */
    fun reverse(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        reason: String?,
        day: LocalDate?,
    ): RecordView<JournalEntry> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (current.status != JournalStatus.POSTED) throw ValidationFailedException("status", current.status)
            val date = day ?: current.data.header.entryDate
            if (date.isBefore(current.data.header.entryDate)) throw ValidationFailedException("date", "before_entry")
            if (homes.currencyOf(date, "date") != current.data.header.currency) throw ValidationFailedException("date", "other_currency")
            if (current.data.header.source == EntrySources.BANK) throw EntrySettledException()
            if (reason.isNullOrBlank()) throw ValidationFailedException("reason", "required")
            view(caller, read(caller, journal.reverse(caller, current, date, reason.trim()).id))
        }

    fun delete(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = support.transactions.inFirm(caller.firmId) {
        val current = draft(caller, id, ifMatch)
        if (current.data.header.source == EntrySources.BANK) throw DeleteNotAllowedException("matched")
        journal.delete(caller, current)
    }

    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<JournalEntry> {
        val record = journal.lock(caller.firmId, id) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun draft(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ) = locked(caller, id, ifMatch).also { requireUnlocked(lockOf(it)) }

    private fun lockOf(record: Stored<JournalEntry>): RecordLock? =
        RecordLock(LockReason.JOURNAL_ENTRY_POSTED, record.data.header.postedAt).takeIf { record.status == JournalStatus.POSTED }

    fun view(
        caller: Caller,
        record: Stored<JournalEntry>,
    ): RecordView<JournalEntry> {
        val may = caller.may(AccountingPermissions.WRITE)
        val open = may && record.status == JournalStatus.DRAFT
        val matched = record.data.header.source == EntrySources.BANK
        val untouched = record.data.reversedBy == null && record.data.header.reversalOf == null
        val actions =
            listOfNotNull(
                RecordAction("edit", ActionKind.EDIT).takeIf { open },
                RecordAction("delete", ActionKind.DELETE).takeIf { open && !matched },
                RecordAction(JournalStatus.REVERSE, ActionKind.COMMAND, input = listOf("reason", "date"))
                    .takeIf { may && record.status == JournalStatus.POSTED && untouched && !matched },
            )
        val moves = JournalStatus.MACHINE.actions(record.status, Unit, caller::may)
        return RecordView(
            RecordTypes.JOURNAL_ENTRY,
            record,
            JournalStatus.MACHINE.status(record.status),
            actions + moves,
            lockOf(record),
        )
    }
}
