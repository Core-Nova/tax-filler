package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.BankMatch
import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EntryHeader
import bg.taxfiller.accounting.model.books.EntryOrigin
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.JournalEntry
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.JournalStatus
import bg.taxfiller.accounting.model.books.LineRef
import bg.taxfiller.accounting.model.books.MatchPart
import bg.taxfiller.accounting.model.books.MatchSuggestion
import bg.taxfiller.accounting.model.books.MovementStatus
import bg.taxfiller.accounting.model.books.MovementView
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.accounting.model.books.Settlement
import bg.taxfiller.accounting.repository.books.BookReadStore
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.IdempotentCreates
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** The journal behind the matches: where drafts are written, what settles what, and which items are open. */
data class ReconciliationBooks(
    val journal: Journal,
    val settlements: JournalStore,
    val reads: BookReadStore,
)

/**
 * Matches bank movements with open receivables and payables. It only suggests: a person accepts, for the whole movement or
 * a part, and gets a draft entry to post; undoing takes back the entry, posted or not, and opens both sides again.
 */
class ReconciliationService(
    private val movements: MovementService,
    private val books: ReconciliationBooks,
    private val gate: BookGate,
    private val creates: IdempotentCreates,
) {
    private val support = gate.support

    fun suggestions(
        caller: Caller,
        id: UUID,
    ): List<MatchSuggestion> =
        support.transactions.inFirm(caller.firmId) {
            val movement = movements.read(caller, id)
            val left = movements.left(movement)
            if (left.signum() == 0 || movement.status == MovementStatus.IGNORED) return@inFirm emptyList()
            MatchScorer.suggest(movement.data, left, open(movement))
        }

    private fun open(movement: Stored<BankMovement>): List<OpenItem> = books.reads.openItems(homeOf(movement), currencyOf(movement), null)

    private fun homeOf(movement: Stored<BankMovement>) = BookHome(movement.firmId, movement.clientId, movement.entityId)

    private fun currencyOf(movement: Stored<BankMovement>) = gate.homes.currencyOf(movement.data.bookingDate, "bookingDate")

    /** Settles [parts] with the movement: a draft entry of the bank account against them, dated as the bank did. */
    fun accept(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        request: CreateRequest,
        parts: List<MatchPart>,
    ): MovementView {
        creates.once(caller, request) {
            val movement = movements.locked(caller, id, ifMatch)
            if (movement.status !in WAITING) throw ValidationFailedException("status", movement.status)
            val left = movements.left(movement)
            val chosen = chosen(movement, left, parts)
            val scores = chosen.map { (item, _) -> MatchScorer.score(movement.data, left, item) }
            val entry = books.journal.insert(caller, homeOf(movement), entry(caller, movement, chosen))
            books.journal.settle(
                entry,
                chosen.mapIndexed { i, (item, part) -> Settlement(item.ref, LineRef(entry.id, i + 2), part.amount) },
            )
            val total = chosen.sumOf { (_, part) -> part.amount }
            val reasons = scores.flatMap { it.reasons }.distinct()
            val match =
                BankMatch(UUID.randomUUID(), id, entry.id, total, scores.minOf { it.score }, reasons, caller.sub, support.now())
            movements.cover(caller, movement, match)
            entry.id
        }
        return movements.get(caller, id)
    }

    private fun chosen(
        movement: Stored<BankMovement>,
        left: BigDecimal,
        parts: List<MatchPart>,
    ): List<Pair<OpenItem, MatchPart>> {
        if (parts.isEmpty()) throw ValidationFailedException("items", "required")
        if (parts.map { it.item }.distinct().size < parts.size) throw ValidationFailedException("items", "duplicate")
        val items = open(movement).associateBy { it.ref }
        val errors = FieldErrors()
        parts.forEachIndexed { i, part ->
            val item = items[part.item]?.takeIf { it.remaining.signum() == movement.data.inBooks.signum() }
            errors.require(item != null, "items[$i]", "not_open")
            val fits = part.amount.signum() > 0 && BookRules.fits(part.amount) && part.amount <= (item?.remaining?.abs() ?: part.amount)
            errors.require(fits, "items[$i].amount", "invalid")
        }
        errors.require(parts.sumOf { it.amount } <= left, "items", "more_than_movement")
        errors.throwIfAny()
        return parts.map { items.getValue(it.item) to it.copy(amount = BookRules.money(it.amount)) }
    }

    private fun entry(
        caller: Caller,
        movement: Stored<BankMovement>,
        chosen: List<Pair<OpenItem, MatchPart>>,
    ): JournalEntry {
        val numbers = chosen.mapNotNull { (item, _) -> item.documentNumber }
        val incoming = movement.data.inBooks.signum() > 0
        val bank = MovementLines.line(movement.data.accountId, chosen.sumOf { (_, part) -> part.amount }, debit = incoming)
        val items =
            chosen.map { (item, part) ->
                MovementLines
                    .line(item.accountId, part.amount, debit = !incoming)
                    .copy(partnerId = item.partnerId, partnerName = item.partnerName)
            }
        val header =
            EntryHeader(
                entryDate = movement.data.bookingDate,
                description = (listOf(if (incoming) RECEIVED else PAID) + numbers).joinToString(" ").take(DESCRIPTION_MAX),
                source = EntrySources.BANK,
                origin = EntryOrigin(movement.id.toString(), movement.version, reasons = listOf("matched_by_person")),
                currency = currencyOf(movement),
                createdBy = caller.sub,
            )
        return JournalEntry(header, listOf(bank) + items)
    }

    /**
     * Takes back what match [matchId] did: its draft is deleted, its posted entry is reversed on [day] (the entry's own
     * day when null). The items and that part of the movement are open again.
     */
    fun undo(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        matchId: UUID,
        day: LocalDate?,
    ): MovementView =
        support.transactions.inFirm(caller.firmId) {
            val movement = movements.locked(caller, id, ifMatch)
            val match = movements.matchOf(movement, matchId)
            val changed = movements.uncover(caller, movement, match)
            val entry = books.journal.lock(movement.firmId, match.entryId) ?: error("a match without its entry")
            if (entry.status == JournalStatus.DRAFT) {
                books.journal.delete(caller, entry)
            } else {
                books.settlements.unsettle(movement.firmId, entry.id)
                books.journal.reverse(caller, entry, day ?: entry.data.header.entryDate, UNDONE)
            }
            movements.view(caller, changed)
        }

    private companion object {
        val WAITING = setOf(MovementStatus.OPEN, MovementStatus.PARTLY)
        const val DESCRIPTION_MAX = 500

        /** Descriptions of the entries, in the language the books are kept in. */
        const val RECEIVED = "Получено плащане"
        const val PAID = "Платено"
        const val UNDONE = "Отменено приспадане на банково движение"
    }
}

/** Lines of entries made from bank movements. */
internal object MovementLines {
    private val NOTHING = BigDecimal("0.00")

    fun line(
        account: UUID,
        amount: BigDecimal,
        debit: Boolean,
    ) = JournalLine(account, debit = if (debit) amount else NOTHING, credit = if (debit) NOTHING else amount)
}

/** Drafts from bank movements no open item was found for: a fee, or money on account of a partner. */
class BankProposer(
    private val movements: MovementService,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
    private val gate: BookGate,
) : Proposer {
    override val source = EntrySources.BANK

    override fun propose(task: ProposalTask): List<Proposed> {
        if (task.request.refs.isEmpty()) throw ValidationFailedException("refs", "required")
        return movements.lockAll(task.home, task.request.refs).map { draft(task, it) }
    }

    private fun draft(
        task: ProposalTask,
        movement: Stored<BankMovement>,
    ): Proposed {
        val ref = movement.id.toString()
        val left = movements.left(movement)
        val selector = if (movement.data.inBooks.signum() > 0) "in" else "out"
        val rule = rules.choose(task.home, source, selector, task.request.rule)
        val problem =
            when {
                movement.status == MovementStatus.IGNORED -> "wrong_state"
                left.signum() == 0 -> "already_posted"
                !rule.enabled -> "rule_off"
                else -> null
            }
        if (problem != null) return Proposed.skip(ref, problem)
        val given = task.request.accounts + (BANK_LINE to movement.data.accountId)
        val use = RuleUse(rule, task.chart, given, EntryPartner(null, movement.data.counterpartyName))
        val reasons = RuleWriter.reasons(use, task.request.accounts)
        val origin = EntryOrigin(ref, movement.version, rule.rule.key, reasons)
        val facts = DraftFacts(movement.data.bookingDate, rule.rule.name.bg, origin)
        val entry = drafts.entry(task, facts, RuleWriter.lines(use, mapOf("amount" to left)))
        return Proposed(ref, entry) { stored -> cover(task, movement, stored.id, left) }
    }

    private fun cover(
        task: ProposalTask,
        movement: Stored<BankMovement>,
        entryId: UUID,
        amount: BigDecimal,
    ) {
        val at = gate.support.now()
        val match = BankMatch(UUID.randomUUID(), movement.id, entryId, amount, null, emptyList(), task.caller.sub, at)
        movements.cover(task.caller, movement, match)
    }

    private companion object {
        const val BANK_LINE = "bank"
    }
}
