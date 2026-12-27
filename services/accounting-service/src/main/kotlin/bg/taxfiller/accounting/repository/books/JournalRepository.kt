package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.Settlement
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.uuid
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.LocalDate
import java.util.UUID

/** Journal entries, their lines and what settles what. */
interface JournalStore : BookRecordStore {
    /** Lets one writer at a time into the books of an entity, until the transaction ends. */
    fun lockEntity(
        firmId: UUID,
        entityId: UUID,
    )

    /** The number the next posted entry of [year] gets; asked under [lockEntity], so there is no gap and no double. */
    fun nextNumber(
        firmId: UUID,
        entityId: UUID,
        year: Int,
    ): Int

    /** The lines of [entries], in their order. */
    fun lines(
        firmId: UUID,
        entries: Collection<UUID>,
    ): Map<UUID, List<JournalLine>>

    fun replaceLines(
        entry: EntityRecordRow,
        lines: List<JournalLine>,
    )

    /** Which of [entries] were taken back, and by which entry. */
    fun reversals(
        firmId: UUID,
        entries: Collection<UUID>,
    ): Map<UUID, UUID>

    /** The records of [source] among [refs] that have an entry, draft or posted, that was not taken back. */
    fun made(
        firmId: UUID,
        entityId: UUID,
        source: String,
        refs: Collection<String>,
    ): Set<String>

    fun settle(
        entry: EntityRecordRow,
        settlements: List<Settlement>,
    )

    /** Whether another entry settles a line of [entryId] or is settled by one. */
    fun settled(
        firmId: UUID,
        entryId: UUID,
    ): Boolean

    /** Forgets what the lines of [entryId] settle. */
    fun unsettle(
        firmId: UUID,
        entryId: UUID,
    )
}

class JdbcJournalRepository(
    jdbc: JdbcClient,
    private val batch: NamedParameterJdbcOperations,
) : JdbcBookRecordRepository(jdbc, "journal_entry", "t.entry_date desc, t.number desc nulls first, t.created_at desc, t.id"),
    JournalStore {
    override fun lockEntity(
        firmId: UUID,
        entityId: UUID,
    ) {
        jdbc
            .sql("select 1 from pg_advisory_xact_lock(hashtextextended(?, 0))")
            .param("books:$firmId:$entityId")
            .query(Int::class.java)
            .single()
    }

    override fun nextNumber(
        firmId: UUID,
        entityId: UUID,
        year: Int,
    ): Int =
        jdbc
            .sql("select coalesce(max(number), 0) + 1 from journal_entry where firm_id = ? and entity_id = ? and year = ?")
            .params(firmId, entityId, year)
            .query(Int::class.java)
            .single()

    override fun lines(
        firmId: UUID,
        entries: Collection<UUID>,
    ): Map<UUID, List<JournalLine>> {
        if (entries.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select l.*, a.code from journal_line l join book_account a on a.id = l.account_id " +
                    "where l.firm_id = :firm and l.entry_id in (:ids) order by l.entry_id, l.line_no",
            ).param("firm", firmId)
            .param("ids", entries.toList())
            .query { rs, _ -> rs.uuid("entry_id") to line(rs) }
            .list()
            .groupBy({ it.first }, { it.second })
    }

    private fun line(rs: ResultSet) =
        JournalLine(
            accountId = rs.uuid("account_id"),
            accountCode = rs.getString("code"),
            debit = rs.getBigDecimal("debit"),
            credit = rs.getBigDecimal("credit"),
            partnerId = rs.getString("partner_id"),
            partnerName = rs.getString("partner_name"),
            dueOn = rs.getString("due_on")?.let(LocalDate::parse),
            note = rs.getString("note"),
            currency = rs.getString("currency"),
            currencyAmount = rs.getBigDecimal("currency_amount"),
        )

    override fun replaceLines(
        entry: EntityRecordRow,
        lines: List<JournalLine>,
    ) {
        jdbc.sql("delete from journal_line where firm_id = ? and entry_id = ?").params(entry.firmId, entry.id).update()
        batch.batchUpdate(INSERT_LINE, lines.mapIndexed { i, line -> params(entry, i + 1, line) }.toTypedArray())
    }

    private fun params(
        entry: EntityRecordRow,
        number: Int,
        line: JournalLine,
    ) = MapSqlParameterSource()
        .addValue("firm", entry.firmId)
        .addValue("entity", entry.entityId)
        .addValue("entry", entry.id)
        .addValue("line", number)
        .addValue("account", line.accountId)
        .addValue("debit", line.debit)
        .addValue("credit", line.credit)
        .addValue("partnerId", line.partnerId)
        .addValue("partnerName", line.partnerName)
        .addValue("partnerKey", line.partnerKey)
        .addValue("dueOn", line.dueOn?.toString())
        .addValue("note", line.note)
        .addValue("currency", line.currency)
        .addValue("currencyAmount", line.currencyAmount)

    override fun reversals(
        firmId: UUID,
        entries: Collection<UUID>,
    ): Map<UUID, UUID> {
        if (entries.isEmpty()) return emptyMap()
        return jdbc
            .sql("select id, reversal_of from journal_entry where firm_id = :firm and reversal_of in (:ids)")
            .param("firm", firmId)
            .param("ids", entries.toList())
            .query { rs, _ -> rs.uuid("reversal_of") to rs.uuid("id") }
            .list()
            .toMap()
    }

    override fun made(
        firmId: UUID,
        entityId: UUID,
        source: String,
        refs: Collection<String>,
    ): Set<String> {
        if (refs.isEmpty()) return emptySet()
        return jdbc
            .sql(
                "select e.source_ref from journal_entry e where e.firm_id = :firm and e.entity_id = :entity and e.source = :source " +
                    "and e.source_ref in (:refs) and e.reversal_of is null " +
                    "and not exists (select 1 from journal_entry r where r.firm_id = e.firm_id and r.reversal_of = e.id)",
            ).param("firm", firmId)
            .param("entity", entityId)
            .param("source", source)
            .param("refs", refs.toList())
            .query(String::class.java)
            .list()
            .toSet()
    }

    override fun settle(
        entry: EntityRecordRow,
        settlements: List<Settlement>,
    ) {
        val rows =
            settlements.map {
                MapSqlParameterSource()
                    .addValue("id", UUID.randomUUID())
                    .addValue("firm", entry.firmId)
                    .addValue("entity", entry.entityId)
                    .addValue("item", it.item.entryId)
                    .addValue("itemLine", it.item.lineNo)
                    .addValue("counter", it.counter.entryId)
                    .addValue("counterLine", it.counter.lineNo)
                    .addValue("amount", it.amount)
                    .addValue("at", entry.updatedAt.sql())
            }
        batch.batchUpdate(INSERT_SETTLEMENT, rows.toTypedArray())
    }

    override fun settled(
        firmId: UUID,
        entryId: UUID,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 from item_settlement where firm_id = :firm and (item_entry = :entry or counter_entry = :entry))")
            .param("firm", firmId)
            .param("entry", entryId)
            .query(Boolean::class.java)
            .single()

    override fun unsettle(
        firmId: UUID,
        entryId: UUID,
    ) {
        jdbc
            .sql("delete from item_settlement where firm_id = :firm and (item_entry = :entry or counter_entry = :entry)")
            .param("firm", firmId)
            .param("entry", entryId)
            .update()
    }

    private companion object {
        const val INSERT_LINE =
            "insert into journal_line (firm_id, entity_id, entry_id, line_no, account_id, debit, credit, partner_id, partner_name, " +
                "partner_key, due_on, note, currency, currency_amount) values (:firm, :entity, :entry, :line, :account, :debit, :credit, " +
                ":partnerId, :partnerName, :partnerKey, :dueOn, :note, :currency, :currencyAmount)"
        const val INSERT_SETTLEMENT =
            "insert into item_settlement " +
                "(id, firm_id, entity_id, item_entry, item_line, counter_entry, counter_line, amount, created_at) " +
                "values (:id, :firm, :entity, :item, :itemLine, :counter, :counterLine, :amount, :at)"
    }
}
