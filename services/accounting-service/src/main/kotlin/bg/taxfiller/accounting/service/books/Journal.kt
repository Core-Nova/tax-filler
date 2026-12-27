package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.AccountingMetrics
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EntryReversedException
import bg.taxfiller.accounting.model.EntrySettledException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EntryHeader
import bg.taxfiller.accounting.model.books.JournalEntry
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.JournalStatus
import bg.taxfiller.accounting.model.books.LineRef
import bg.taxfiller.accounting.model.books.Settlement
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import java.time.LocalDate
import java.util.UUID

/**
 * Writes the journal, for whoever makes an entry (a person, a proposal, a bank match, a reversal): always in an open
 * period, in accounts of the company's own chart, balanced, and never changed once posted. Runs in the caller's transaction.
 */
class Journal(
    private val store: JournalStore,
    private val rows: RecordRowMapper<EntryHeader>,
    private val chart: ChartOfAccounts,
    private val locks: BookLocks,
    private val support: RecordSupport,
    private val metrics: AccountingMetrics,
) {
    /** [list] with their lines and what took them back. */
    fun open(
        firmId: UUID,
        list: List<EntityRecordRow>,
    ): List<Stored<JournalEntry>> {
        val ids = list.map { it.id }
        val lines = store.lines(firmId, ids)
        val reversals = store.reversals(firmId, ids)
        return list.map { row -> rows.toModel(row).with(lines[row.id].orEmpty(), reversals[row.id]) }
    }

    fun find(
        firmId: UUID,
        id: UUID,
    ): Stored<JournalEntry>? = store.find(firmId, id)?.let { open(firmId, listOf(it)).single() }

    /** The entry for a change; the company's books are held first, as every writer does, so two of them never wait for each other. */
    fun lock(
        firmId: UUID,
        id: UUID,
    ): Stored<JournalEntry>? {
        val found = store.find(firmId, id) ?: return null
        locks.hold(firmId, found.entityId)
        return store.lock(firmId, id)?.let { open(firmId, listOf(it)).single() }
    }

    /** Stores [entry] as a draft of [home]'s company. */
    fun insert(
        caller: Caller,
        home: BookHome,
        entry: JournalEntry,
    ): Stored<JournalEntry> {
        locks.requireOpen(home.firmId, home.entityId, entry.header.entryDate)
        requireAccounts(home, entry.lines)
        val now = support.now()
        val record =
            Stored(UUID.randomUUID(), home.firmId, home.clientId, home.entityId, 1, JournalStatus.DRAFT, entry, now, now)
        val row = row(record)
        store.insert(row)
        store.replaceLines(row, entry.lines)
        support.history(RecordTypes.JOURNAL_ENTRY, record, support.created(caller, entry.header.source))
        return record
    }

    /** Stores [changed], a draft, as the next version. */
    fun update(
        changed: Stored<JournalEntry>,
        before: LocalDate,
    ): Stored<JournalEntry> {
        val home = BookHome(changed.firmId, changed.clientId, changed.entityId)
        locks.requireOpen(home.firmId, home.entityId, minOf(before, changed.data.header.entryDate))
        requireAccounts(home, changed.data.lines)
        val next = changed.copy(version = changed.version + 1, updatedAt = support.now())
        store.update(row(next))
        store.replaceLines(row(next), next.data.lines)
        return next
    }

    /** Gives a draft its number of the year and puts it in the books. */
    fun post(
        caller: Caller,
        draft: Stored<JournalEntry>,
    ): Stored<JournalEntry> {
        val header = draft.data.header
        locks.requireOpen(draft.firmId, draft.entityId, header.entryDate)
        val number = store.nextNumber(draft.firmId, draft.entityId, header.entryDate.year)
        val now = support.now()
        val posted = draft.data.copy(header = header.copy(number = number, postedBy = caller.sub, postedAt = now))
        val next = draft.copy(version = draft.version + 1, status = JournalStatus.POSTED, data = posted, updatedAt = now)
        store.update(row(next))
        support.history(RecordTypes.JOURNAL_ENTRY, next, support.moved(caller, draft.status, next.status))
        metrics.journalPosted(header.source)
        return next
    }

    /** Posts an entry with the sides of [original] exchanged; lines that were open items settle each other. */
    fun reverse(
        caller: Caller,
        original: Stored<JournalEntry>,
        day: LocalDate,
        reason: String,
    ): Stored<JournalEntry> {
        if (original.data.reversedBy != null || original.data.header.reversalOf != null) throw EntryReversedException()
        if (store.settled(original.firmId, original.id)) throw EntrySettledException()
        val header = original.data.header
        val back =
            JournalEntry(
                header.copy(
                    entryDate = day,
                    description = reason,
                    origin = null,
                    number = null,
                    reversalOf = original.id,
                    createdBy = caller.sub,
                    postedBy = null,
                    postedAt = null,
                ),
                original.data.lines.map { it.mirrored() },
            )
        val draft = insert(caller, BookHome(original.firmId, original.clientId, original.entityId), back)
        store.settle(row(draft), settlements(original, draft))
        val posted = post(caller, draft)
        val note = HistoryLine(support.now(), caller.actorId, HistoryKind.SYSTEM, note = JournalStatus.REVERSE)
        support.history(RecordTypes.JOURNAL_ENTRY, original, note)
        return posted
    }

    private fun settlements(
        original: Stored<JournalEntry>,
        back: Stored<JournalEntry>,
    ): List<Settlement> {
        val open = chart.of(original.firmId, original.entityId)
        return original.data.lines.mapIndexedNotNull { i, line ->
            val keeps =
                open
                    .byId(line.accountId)
                    ?.data
                    ?.role
                    ?.keepsOpenItems == true
            if (keeps) Settlement(LineRef(original.id, i + 1), LineRef(back.id, i + 1), line.signed.abs()) else null
        }
    }

    fun settle(
        entry: Stored<JournalEntry>,
        settlements: List<Settlement>,
    ) = store.settle(row(entry), settlements)

    /** Deletes a draft with its lines and whatever they settled. */
    fun delete(
        caller: Caller,
        draft: Stored<JournalEntry>,
    ) {
        locks.requireOpen(draft.firmId, draft.entityId, draft.data.header.entryDate)
        store.delete(draft.firmId, draft.id)
        support.history(RecordTypes.JOURNAL_ENTRY, draft, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED))
    }

    private fun requireAccounts(
        home: BookHome,
        lines: List<JournalLine>,
    ) {
        val accounts = chart.of(home)
        val errors = FieldErrors()
        lines.forEachIndexed { i, line ->
            val known = accounts.byId(line.accountId) != null
            errors.require(known, "lines[$i].accountId", "not_found")
            errors.require(!known || accounts.active(line.accountId) != null, "lines[$i].accountId", "closed")
        }
        errors.throwIfAny()
    }

    private fun Stored<EntryHeader>.with(
        lines: List<JournalLine>,
        reversedBy: UUID?,
    ) = Stored(id, firmId, clientId, entityId, version, status, JournalEntry(data, lines, reversedBy), createdAt, updatedAt)

    private fun row(record: Stored<JournalEntry>): EntityRecordRow =
        with(record) { rows.toRow(Stored(id, firmId, clientId, entityId, version, status, data.header, createdAt, updatedAt)) }
}
