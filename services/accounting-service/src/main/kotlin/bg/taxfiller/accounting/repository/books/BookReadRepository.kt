package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.AccountRole
import bg.taxfiller.accounting.model.books.AccountTag
import bg.taxfiller.accounting.model.books.AccountType
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.LedgerRow
import bg.taxfiller.accounting.model.books.LineRef
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.accounting.model.books.Sides
import bg.taxfiller.accounting.model.books.TrialBalanceRow
import bg.taxfiller.accounting.repository.texts
import bg.taxfiller.accounting.repository.uuid
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** The months a read covers, and the currency the books are kept in there. */
data class BookSpan(
    val from: YearMonth,
    val to: YearMonth,
    val currency: String,
) {
    /** Days as the text the tables compare. */
    val first: String get() = from.atDay(1).toString()
    val last: String get() = to.atEndOfMonth().toString()
}

/** Sums over posted entries: what the trial balance, the general ledger, open items and the yearly figures are read from. */
interface BookReadStore {
    /** Every account with a balance before [span] or a line in it, by number; entries of [without] do not count. */
    fun balances(
        home: BookHome,
        span: BookSpan,
        without: String? = null,
    ): List<TrialBalanceRow>

    /** The lines of [accountId] in [span], in the order of the journal, each with the balance after it. */
    fun ledger(
        home: BookHome,
        span: BookSpan,
        accountId: UUID,
        page: IntRange,
    ): List<LedgerRow>

    /**
     * The lines of receivable and payable accounts with what is left of them. With [asOf] as the books stood on that
     * day; without it as they stand now, drafts of bank matches already taken off.
     */
    fun openItems(
        home: BookHome,
        currency: String,
        asOf: LocalDate?,
    ): List<OpenItem>
}

class JdbcBookReadRepository(
    private val jdbc: JdbcClient,
) : BookReadStore {
    override fun balances(
        home: BookHome,
        span: BookSpan,
        without: String?,
    ): List<TrialBalanceRow> =
        jdbc
            .sql(BALANCES)
            .param("firm", home.firmId)
            .param("entity", home.entityId)
            .param("currency", span.currency)
            .param("first", span.first)
            .param("last", span.last)
            .param("without", without.orEmpty())
            .query { rs, _ -> balance(rs) }
            .list()
            .filter { it.opening != Sides.NONE || it.turnover != Sides.NONE }

    private fun balance(rs: ResultSet): TrialBalanceRow {
        val opening = Sides.net(rs.getBigDecimal("before_debit").setScale(2), rs.getBigDecimal("before_credit").setScale(2))
        val turnover = Sides(rs.getBigDecimal("debit").setScale(2), rs.getBigDecimal("credit").setScale(2))
        val after = opening + turnover
        return TrialBalanceRow(
            accountId = rs.uuid("id"),
            code = rs.getString("code"),
            name = rs.getString("name"),
            type = AccountType.entries.first { it.key == rs.getString("type") },
            role = AccountRole.entries.firstOrNull { it.key == rs.getString("role") },
            taxTag = AccountTag.entries.firstOrNull { it.key == rs.getString("tag") },
            opening = opening,
            turnover = turnover,
            closing = Sides.net(after.debit, after.credit),
        )
    }

    override fun ledger(
        home: BookHome,
        span: BookSpan,
        accountId: UUID,
        page: IntRange,
    ): List<LedgerRow> =
        jdbc
            .sql(LEDGER)
            .param("firm", home.firmId)
            .param("entity", home.entityId)
            .param("currency", span.currency)
            .param("first", span.first)
            .param("last", span.last)
            .param("account", accountId)
            .param("size", page.last - page.first + 1)
            .param("offset", page.first)
            .query { rs, _ ->
                LedgerRow(
                    entryId = rs.uuid("entry_id"),
                    lineNo = rs.getInt("line_no"),
                    number = rs.getInt("number"),
                    date = LocalDate.parse(rs.getString("entry_date")),
                    description = rs.getString("description"),
                    documentNumber = rs.getString("document_number"),
                    source = rs.getString("source"),
                    partnerId = rs.getString("partner_id"),
                    partnerName = rs.getString("partner_name"),
                    against = rs.texts("against"),
                    debit = rs.getBigDecimal("debit"),
                    credit = rs.getBigDecimal("credit"),
                    balance = rs.getBigDecimal("balance"),
                )
            }.list()

    override fun openItems(
        home: BookHome,
        currency: String,
        asOf: LocalDate?,
    ): List<OpenItem> =
        jdbc
            .sql(OPEN_ITEMS)
            .param("firm", home.firmId)
            .param("entity", home.entityId)
            .param("currency", currency)
            .param("day", asOf?.toString().orEmpty())
            .query { rs, _ -> item(rs) }
            .list()
            .filter { it.remaining.signum() != 0 }

    private fun item(rs: ResultSet): OpenItem {
        val amount = rs.getBigDecimal("amount")
        val left = amount.abs() - rs.getBigDecimal("settled")
        return OpenItem(
            ref = LineRef(rs.uuid("entry_id"), rs.getInt("line_no")),
            accountId = rs.uuid("account_id"),
            accountCode = rs.getString("code"),
            partnerId = rs.getString("partner_id"),
            partnerName = rs.getString("partner_name"),
            partnerKey = rs.getString("partner_key"),
            documentNumber = rs.getString("document_number"),
            date = LocalDate.parse(rs.getString("entry_date")),
            dueOn = rs.getString("due_on")?.let(LocalDate::parse),
            amount = amount,
            remaining = left * BigDecimal(amount.signum()),
        )
    }

    private companion object {
        const val POSTED =
            "e.firm_id = :firm and e.entity_id = :entity and e.status = 'posted' and e.currency = :currency"

        const val BALANCES =
            "select a.id, a.code, a.data ->> 'name' as name, a.data ->> 'type' as type, a.data ->> 'role' as role, " +
                "a.data ->> 'taxTag' as tag, " +
                "coalesce(sum(l.debit) filter (where e.entry_date < :first), 0) as before_debit, " +
                "coalesce(sum(l.credit) filter (where e.entry_date < :first), 0) as before_credit, " +
                "coalesce(sum(l.debit) filter (where e.entry_date >= :first), 0) as debit, " +
                "coalesce(sum(l.credit) filter (where e.entry_date >= :first), 0) as credit " +
                "from journal_line l join journal_entry e on e.id = l.entry_id join book_account a on a.id = l.account_id " +
                "where $POSTED and e.entry_date <= :last and e.source <> :without group by a.id order by a.code, a.id"

        const val LEDGER =
            "select * from (select l.entry_id, l.line_no, e.number, e.entry_date, e.source, e.year, " +
                "e.data ->> 'description' as description, " +
                "e.data -> 'document' ->> 'number' as document_number, l.partner_id, l.partner_name, l.debit, l.credit, " +
                "sum(l.debit - l.credit) over (order by e.entry_date, e.year, e.number, l.line_no) as balance, " +
                "array(select distinct o.code from journal_line x join book_account o on o.id = x.account_id " +
                "where x.entry_id = l.entry_id and x.account_id <> l.account_id " +
                "and (x.debit = 0) <> (l.debit = 0) order by o.code) as against " +
                "from journal_line l join journal_entry e on e.id = l.entry_id " +
                "where $POSTED and l.account_id = :account and e.entry_date <= :last) t " +
                "where t.entry_date >= :first order by t.entry_date, t.year, t.number, t.line_no limit :size offset :offset"

        const val OPEN_ITEMS =
            "select l.entry_id, l.line_no, l.account_id, a.code, l.partner_id, l.partner_name, l.partner_key, l.due_on, e.entry_date, " +
                "e.data -> 'document' ->> 'number' as document_number, l.debit - l.credit as amount, " +
                "coalesce((select sum(s.amount) from item_settlement s join journal_entry c on c.id = case " +
                "when s.item_entry = l.entry_id and s.item_line = l.line_no then s.counter_entry else s.item_entry end " +
                "where s.firm_id = l.firm_id and ((s.item_entry = l.entry_id and s.item_line = l.line_no) " +
                "or (s.counter_entry = l.entry_id and s.counter_line = l.line_no)) " +
                "and (:day = '' or (c.status = 'posted' and c.entry_date <= :day))), 0) as settled " +
                "from journal_line l join journal_entry e on e.id = l.entry_id join book_account a on a.id = l.account_id " +
                "where $POSTED and a.data ->> 'role' in ('receivable', 'payable') and (:day = '' or e.entry_date <= :day) " +
                "order by l.partner_key, e.entry_date, e.number, l.line_no"
    }
}
