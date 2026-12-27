package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.AccountLedger
import bg.taxfiller.accounting.model.books.AccountType
import bg.taxfiller.accounting.model.books.AgedItem
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EntryOrigin
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.accounting.model.books.OpenItems
import bg.taxfiller.accounting.model.books.PartnerItems
import bg.taxfiller.accounting.model.books.Sides
import bg.taxfiller.accounting.model.books.TagAmount
import bg.taxfiller.accounting.model.books.TrialBalance
import bg.taxfiller.accounting.model.books.TrialBalanceRow
import bg.taxfiller.accounting.model.books.YearFigures
import bg.taxfiller.accounting.repository.Cursors
import bg.taxfiller.accounting.repository.Slice
import bg.taxfiller.accounting.repository.books.BookReadStore
import bg.taxfiller.accounting.repository.books.BookSpan
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.AbsenceCover
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Months a person asks a read for; the first defaults to the last, the last to the first. */
data class AskedSpan(
    val from: String?,
    val to: String?,
)

/** Which lines of the general ledger: the months and a page of them. */
data class LedgerPage(
    val span: AskedSpan,
    val limit: Int,
    val cursor: String?,
)

/** What posted entries add up to: the trial balance, the general ledger, open items and the figures of a year. */
class BookReadService(
    private val store: BookReadStore,
    private val accounts: BookRecordService<BookAccount>,
    private val assets: AssetBook,
    private val homes: BookHomes,
    private val support: RecordSupport,
) {
    fun trialBalance(
        caller: Caller,
        entityId: UUID,
        asked: AskedSpan,
    ): TrialBalance {
        val span = span(asked)
        return support.transactions.inFirm(caller.firmId) { balance(homes.forReading(caller, entityId), span) }
    }

    /** The trial balance of [span], in the caller's transaction. */
    fun balance(
        home: BookHome,
        span: BookSpan,
    ): TrialBalance = TrialBalance.of(span.from, span.to, span.currency, store.balances(home, span))

    /** The months as a span; 400 when they are out of order or the books changed currency between them. */
    fun span(asked: AskedSpan): BookSpan {
        val from = BookRules.month(asked.from ?: asked.to, "from")
        val to = BookRules.month(asked.to ?: asked.from, "to")
        if (to < from) throw ValidationFailedException("to", "before_from")
        val currency = homes.currencyOf(to.year, "to")
        if (homes.currencyOf(from.year, "from") != currency) throw ValidationFailedException("from", "other_currency")
        return BookSpan(from, to, currency)
    }

    /** One account's lines in the months asked, a page at a time, with its balances around them. */
    fun ledger(
        caller: Caller,
        accountId: UUID,
        asked: LedgerPage,
    ): AccountLedger {
        val span = span(asked.span)
        val offset = Cursors.offset(asked.cursor)
        return support.transactions.inFirm(caller.firmId) {
            val account = accounts.read(caller, accountId)
            val home = homes.forReading(caller, account.entityId)
            val row = store.balances(home, span).firstOrNull { it.accountId == accountId }
            val lines = store.ledger(home, span, accountId, offset..offset + asked.limit)
            val page = Slice.byOffset(lines, asked.limit, offset)
            AccountLedger(
                accountId = accountId,
                code = account.data.code,
                name = account.data.name,
                from = span.from,
                to = span.to,
                currency = span.currency,
                opening = row?.opening ?: Sides.NONE,
                turnover = row?.turnover ?: Sides.NONE,
                closing = row?.closing ?: Sides.NONE,
                rows = page.rows,
                nextCursor = page.nextCursor,
            )
        }
    }

    /** Who owed what on [day] (today when null), by partner and age. */
    fun openItems(
        caller: Caller,
        entityId: UUID,
        day: LocalDate?,
    ): OpenItems {
        val asOf = day ?: AbsenceCover.dayOf(support.now())
        val currency = homes.currencyOf(asOf, "asOf")
        return support.transactions.inFirm(caller.firmId) {
            val items = store.openItems(homes.forReading(caller, entityId), currency, asOf)
            OpenItems(
                asOf = asOf,
                currency = currency,
                receivable = items.map { it.remaining }.filter { it.signum() > 0 }.fold(NOTHING, BigDecimal::add),
                payable =
                    items
                        .map { it.remaining }
                        .filter { it.signum() < 0 }
                        .fold(NOTHING, BigDecimal::add)
                        .negate(),
                partners = items.groupBy { it.partnerKey }.values.map { partner(it, asOf) },
            )
        }
    }

    private fun partner(
        items: List<OpenItem>,
        asOf: LocalDate,
    ): PartnerItems {
        val aged =
            items.map { item ->
                val days = ChronoUnit.DAYS.between(item.dueOn ?: item.date, asOf)
                AgedItem(item, days, Ages.bandOf(days))
            }
        val bands =
            Ages.BANDS.associateWith { band ->
                aged.filter { it.band == band }.fold(NOTHING) { sum, it -> sum + it.item.remaining }
            }
        val named = items.firstOrNull { it.partnerName != null } ?: items.first()
        return PartnerItems(items.first().partnerId, named.partnerName, items.fold(NOTHING) { sum, it -> sum + it.remaining }, bands, aged)
    }

    fun yearFigures(
        caller: Caller,
        entityId: UUID,
        year: Int,
    ): YearFigures {
        val currency = homes.currencyOf(year, "year")
        val span = BookSpan(YearMonth.of(year, 1), YearMonth.of(year, LAST_MONTH), currency)
        val rates = assets.rates(year..year)
        return support.transactions.inFirm(caller.firmId) {
            val home = homes.forReading(caller, entityId)
            val before = store.balances(home, span, without = EntrySources.YEAR_CLOSE)
            val after = store.balances(home, span)
            val income = resultOf(before, AccountType.INCOME).negate()
            val expense = resultOf(before, AccountType.EXPENSE)
            YearFigures(
                year = year,
                currency = currency,
                income = income,
                expense = expense,
                result = income - expense,
                resultCarried = resultLeft(after).isEmpty(),
                assets = closingOf(after, AccountType.ASSET),
                liabilities = closingOf(after, AccountType.LIABILITY).negate(),
                equity = closingOf(after, AccountType.EQUITY).negate(),
                tags = tags(before),
                depreciation = assets.ofYear(home, year, rates),
                accounts = before.filter { it.type.ofResult },
            )
        }
    }

    /** What the accounts of [type] did in the year, debit less credit. */
    private fun resultOf(
        rows: List<TrialBalanceRow>,
        type: AccountType,
    ) = rows.filter { it.type == type }.fold(NOTHING) { sum, it -> sum + it.turnover.debit - it.turnover.credit }

    private fun closingOf(
        rows: List<TrialBalanceRow>,
        type: AccountType,
    ) = rows.filter { it.type == type }.fold(NOTHING) { sum, it -> sum + it.closing.debit - it.closing.credit }

    private fun tags(rows: List<TrialBalanceRow>): List<TagAmount> =
        rows
            .filter { it.taxTag != null && it.type.ofResult }
            .groupBy { it.taxTag!! }
            .map { (tag, list) ->
                TagAmount(tag, list.fold(NOTHING) { sum, it -> sum + (it.turnover.debit - it.turnover.credit).abs() }, list.map { it.code })
            }.sortedBy { it.tag }

    companion object {
        private const val LAST_MONTH = 12
        private val NOTHING = BigDecimal("0.00")

        /** The income and expense accounts that still hold a balance. */
        fun resultLeft(rows: List<TrialBalanceRow>): List<TrialBalanceRow> =
            rows.filter { it.type.ofResult && it.closing.debit.compareTo(it.closing.credit) != 0 }
    }
}

/** How old an open item is: the usual bands of an aged list, from the day it was due. */
object Ages {
    private const val MONTH = 30L
    private const val TWO = 60L
    private const val THREE = 90L
    private const val YEAR = 365L
    val BANDS = listOf("not_due", "to_30", "to_60", "to_90", "to_365", "over_365")

    fun bandOf(days: Long): String =
        when {
            days <= 0 -> "not_due"
            days <= MONTH -> "to_30"
            days <= TWO -> "to_60"
            days <= THREE -> "to_90"
            days <= YEAR -> "to_365"
            else -> "over_365"
        }
}

/** A draft that carries income and expense of a year to the account of the result, dated on its last day. */
class YearResultProposer(
    private val reads: BookReadStore,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
    private val homes: BookHomes,
) : Proposer {
    override val source = EntrySources.YEAR_CLOSE

    override fun propose(task: ProposalTask): List<Proposed> {
        val year = task.request.year ?: throw ValidationFailedException("year", "required")
        val ref = year.toString()
        val rule = rules.choose(task.home, source, null, task.request.rule)
        if (!rule.enabled) return listOf(Proposed.skip(ref, "rule_off"))
        if (ref in drafts.made(task, listOf(ref))) return listOf(Proposed.skip(ref, "already_posted"))
        val span = BookSpan(YearMonth.of(year, 1), YearMonth.of(year, LAST_MONTH), homes.currencyOf(year, "year"))
        val left = BookReadService.resultLeft(reads.balances(task.home, span))
        if (left.isEmpty()) return emptyList()
        val use = RuleUse(rule, task.chart, task.request.accounts)
        val cleared = left.map { JournalLine(it.accountId, debit = it.closing.credit, credit = it.closing.debit) }
        val result = cleared.fold(BigDecimal.ZERO) { sum, it -> sum + it.debit - it.credit }
        val lines = cleared + RuleWriter.lines(use, mapOf("result" to result))
        val origin = EntryOrigin(ref, rule = rule.rule.key, reasons = RuleWriter.reasons(use, task.request.accounts))
        val facts = DraftFacts(span.to.atEndOfMonth(), "${rule.rule.name.bg}, $year", origin)
        return listOf(Proposed(ref, drafts.entry(task, facts, lines)))
    }

    private companion object {
        const val LAST_MONTH = 12
    }
}
