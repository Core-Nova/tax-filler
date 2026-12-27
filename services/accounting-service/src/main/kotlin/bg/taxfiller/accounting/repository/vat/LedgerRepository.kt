package bg.taxfiller.accounting.repository.vat

import bg.taxfiller.accounting.model.vat.Ledger
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.util.UUID

/** The month as a whole: its sums, its numbering and whether it changed. */
interface LedgerStore {
    /** Entries by ledger and status. */
    fun statusCounts(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Map<String, Int>>

    /** Sums of the `ready` entries by ledger and printed column. */
    fun totals(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Map<String, BigDecimal>>

    /** Entries (not excluded) by ledger that look like another one and were not accepted as meant. */
    fun openDuplicates(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Int>

    /** A value that changes whenever an entry of the month is added, changed or removed. */
    fun stamp(
        firmId: UUID,
        periodId: UUID,
    ): String

    /** Makes the entries of an import that look like another entry drafts, for a person to look at; returns how many. */
    fun draftDuplicates(
        firmId: UUID,
        importId: UUID,
    ): Int

    /** Gives the `ready` entries their serial numbers, from 1 in each ledger. */
    fun number(
        firmId: UUID,
        periodId: UUID,
    )

    /** Takes the serial numbers away again (a reopened month). */
    fun unnumber(
        firmId: UUID,
        periodId: UUID,
    )
}

class JdbcLedgerRepository(
    private val jdbc: JdbcClient,
) : LedgerStore {
    override fun statusCounts(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Map<String, Int>> =
        jdbc
            .sql("select ledger, status, count(*) as n from vat_entry where firm_id = ? and period_id = ? group by ledger, status")
            .params(firmId, periodId)
            .query { rs, _ -> Triple(rs.getString("ledger"), rs.getString("status"), rs.getInt("n")) }
            .list()
            .byLedger()

    override fun totals(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Map<String, BigDecimal>> =
        jdbc
            .sql(
                "select e.ledger, a.key as printed, sum(cast(a.value as numeric)) as total from vat_entry e " +
                    "cross join lateral jsonb_each_text(e.amounts) a " +
                    "where e.firm_id = ? and e.period_id = ? and e.status = 'ready' group by e.ledger, a.key",
            ).params(firmId, periodId)
            .query { rs, _ -> Triple(rs.getString("ledger"), rs.getString("printed"), rs.getBigDecimal("total")) }
            .list()
            .byLedger()

    override fun openDuplicates(
        firmId: UUID,
        periodId: UUID,
    ): Map<Ledger, Int> =
        jdbc
            .sql(
                "select t.ledger, count(*) as n from vat_entry t where t.firm_id = ? and t.period_id = ? " +
                    "and t.status <> 'excluded' and not t.accept_duplicate and $TWINS > 0 group by t.ledger",
            ).params(firmId, periodId)
            .query { rs, _ -> Ledger.ofKey(rs.getString("ledger"))!! to rs.getInt("n") }
            .list()
            .toMap()

    override fun stamp(
        firmId: UUID,
        periodId: UUID,
    ): String =
        jdbc
            .sql(
                "select coalesce(md5(string_agg(id::text || ':' || version, ',' order by id)), 'empty') from vat_entry " +
                    "where firm_id = ? and period_id = ?",
            ).params(firmId, periodId)
            .query(String::class.java)
            .single()

    override fun draftDuplicates(
        firmId: UUID,
        importId: UUID,
    ): Int =
        jdbc
            .sql("update vat_entry t set status = 'draft' where t.firm_id = ? and t.import_id = ? and t.status = 'ready' and $TWINS > 0")
            .params(firmId, importId)
            .update()

    override fun number(
        firmId: UUID,
        periodId: UUID,
    ) {
        jdbc
            .sql(
                "update vat_entry e set order_no = n.no from " +
                    "(select id, row_number() over (partition by ledger order by $LEDGER_ORDER) as no " +
                    "from vat_entry where firm_id = ? and period_id = ? and status = 'ready') n where e.firm_id = ? and e.id = n.id",
            ).params(firmId, periodId, firmId)
            .update()
    }

    override fun unnumber(
        firmId: UUID,
        periodId: UUID,
    ) {
        jdbc.sql("update vat_entry set order_no = null where firm_id = ? and period_id = ?").params(firmId, periodId).update()
    }

    private fun <T> List<Triple<String, String, T>>.byLedger(): Map<Ledger, Map<String, T>> =
        groupBy({ Ledger.ofKey(it.first)!! }, { it.second to it.third }).mapValues { (_, pairs) -> pairs.toMap() }
}
