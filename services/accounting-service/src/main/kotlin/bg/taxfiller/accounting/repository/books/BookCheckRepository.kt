package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.BookHome
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.LocalDate
import java.time.YearMonth

/** Counts for the closing checklist: what is waiting in the journal and in the records the journal is made from. */
interface BookCheckStore {
    fun drafts(
        home: BookHome,
        to: LocalDate,
    ): Int

    /** Months up to [last] with an entry, oldest first. */
    fun monthsWithEntries(
        home: BookHome,
        last: YearMonth,
    ): List<YearMonth>

    /** Ready entries of the VAT ledgers of these months without an entry in the journal. */
    fun vatUnposted(
        home: BookHome,
        from: YearMonth,
        to: YearMonth,
    ): Int

    /** Closed payroll months without an entry in the journal. */
    fun payrollUnposted(
        home: BookHome,
        from: YearMonth,
        to: YearMonth,
    ): Int

    fun bankUnmatched(
        home: BookHome,
        from: LocalDate,
        to: LocalDate,
    ): Int

    /** Accounts of the starting list with lines that nobody confirmed for the company. */
    fun unconfirmedAccounts(
        home: BookHome,
        to: LocalDate,
    ): Int
}

class JdbcBookCheckRepository(
    private val jdbc: JdbcClient,
) : BookCheckStore {
    override fun drafts(
        home: BookHome,
        to: LocalDate,
    ): Int = count("journal_entry t where $OF and t.status = 'draft' and t.entry_date <= :to", home, "" to to.toString())

    override fun monthsWithEntries(
        home: BookHome,
        last: YearMonth,
    ): List<YearMonth> =
        jdbc
            .sql(
                "select distinct left(t.entry_date, 7) as month from journal_entry t " +
                    "where $OF and t.status = 'posted' and left(t.entry_date, 7) <= :last order by month",
            ).param("firm", home.firmId)
            .param("entity", home.entityId)
            .param("last", last.toString())
            .query { rs, _ -> YearMonth.parse(rs.getString("month")) }
            .list()

    override fun vatUnposted(
        home: BookHome,
        from: YearMonth,
        to: YearMonth,
    ): Int =
        count(
            "vat_entry t join vat_period p on p.id = t.period_id where $OF and t.status = 'ready' " +
                "and p.period >= :from and p.period <= :to and not exists (${posted("vat_entry")})",
            home,
            from.toString() to to.toString(),
        )

    override fun payrollUnposted(
        home: BookHome,
        from: YearMonth,
        to: YearMonth,
    ): Int =
        count(
            "payroll_run t where $OF and t.status in ('closed', 'filed') and t.period >= :from and t.period <= :to " +
                "and not exists (${posted("payroll_run")})",
            home,
            from.toString() to to.toString(),
        )

    /** The entry made of record `t`, unless it was taken back; [source] is a constant of the callers. */
    private fun posted(source: String) =
        "select 1 from journal_entry e where e.firm_id = t.firm_id and e.entity_id = t.entity_id and e.source = '$source' " +
            "and e.source_ref = t.id::text and e.reversal_of is null " +
            "and not exists (select 1 from journal_entry r where r.firm_id = e.firm_id and r.reversal_of = e.id)"

    override fun bankUnmatched(
        home: BookHome,
        from: LocalDate,
        to: LocalDate,
    ): Int =
        count(
            "bank_movement t where $OF and t.status in ('open', 'partly') and t.booked_on >= :from and t.booked_on <= :to",
            home,
            from.toString() to to.toString(),
        )

    override fun unconfirmedAccounts(
        home: BookHome,
        to: LocalDate,
    ): Int =
        count(
            "book_account t where $OF and (t.data ->> 'verify')::boolean and exists (select 1 from journal_line l " +
                "join journal_entry e on e.id = l.entry_id where l.firm_id = t.firm_id and l.account_id = t.id and e.entry_date <= :to)",
            home,
            "" to to.toString(),
        )

    private fun count(
        what: String,
        home: BookHome,
        span: Pair<String, String>,
    ): Int =
        jdbc
            .sql("select count(*) from $what")
            .param("firm", home.firmId)
            .param("entity", home.entityId)
            .param("from", span.first)
            .param("to", span.second)
            .query(Int::class.java)
            .single()

    private companion object {
        const val OF = "t.firm_id = :firm and t.entity_id = :entity"
    }
}
