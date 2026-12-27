package bg.taxfiller.accounting.repository.vat

import bg.taxfiller.accounting.mapper.vat.EntryRowMapper
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.vat.EarlierDocument
import bg.taxfiller.accounting.model.vat.EntryQuery
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.VatEntry
import bg.taxfiller.accounting.repository.Cursors
import bg.taxfiller.accounting.repository.Filter
import bg.taxfiller.accounting.repository.Slice
import bg.taxfiller.accounting.repository.common
import bg.taxfiller.accounting.repository.countByStatus
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** Reads and writes ledger entries; every call runs in the firm's transaction. */
interface EntryStore {
    fun find(
        firmId: UUID,
        id: UUID,
    ): Stored<VatEntry>?

    /** The entry, locked until the transaction ends. */
    fun lock(
        firmId: UUID,
        id: UUID,
    ): Stored<VatEntry>?

    fun insert(entries: List<Stored<VatEntry>>)

    fun update(entry: Stored<VatEntry>)

    fun delete(
        firmId: UUID,
        id: UUID,
    )

    fun list(
        viewer: Viewer,
        query: EntryQuery,
    ): Slice<Stored<VatEntry>>

    fun counts(
        viewer: Viewer,
        query: EntryQuery,
    ): Map<String, Int>

    /** The entries of the month in [status], in the order the ledgers are numbered in. */
    fun ofPeriod(
        firmId: UUID,
        periodId: UUID,
        status: String,
    ): List<Stored<VatEntry>>

    /**
     * Whether [ledger] has an entry that is not excluded from the document, whatever its version. Two requests about one
     * document wait for each other here until the transaction ends.
     */
    fun documentPosted(
        firmId: UUID,
        documentId: UUID,
        ledger: Ledger,
    ): Boolean

    /**
     * Documents of the 12 months before [month] that this month's checks need: those with a number this month has too,
     * and the sales of the month before (the own number series).
     */
    fun earlier(
        firmId: UUID,
        entityId: UUID,
        periodId: UUID,
        month: YearMonth,
    ): List<EarlierDocument>
}

/** The order of a ledger: by document date, then as entered. Numbering and the engine's rows both use it. */
internal const val LEDGER_ORDER = "ledger, document_date nulls last, created_at, id"

internal const val TWINS =
    "(select count(*) from vat_entry d where d.firm_id = t.firm_id and d.entity_id = t.entity_id and d.ledger = t.ledger " +
        "and d.document_type = t.document_type and t.number_key <> '' and d.number_key = t.number_key and d.partner_key = t.partner_key " +
        "and d.id <> t.id and d.status <> 'excluded')"

private const val EARLIER_MONTHS = 12L

class JdbcEntryRepository(
    private val jdbc: JdbcClient,
    private val batch: NamedParameterJdbcOperations,
    private val rows: EntryRowMapper,
) : EntryStore {
    override fun find(
        firmId: UUID,
        id: UUID,
    ): Stored<VatEntry>? = one(firmId, id, "")

    override fun lock(
        firmId: UUID,
        id: UUID,
    ): Stored<VatEntry>? = one(firmId, id, " for update of t")

    private fun one(
        firmId: UUID,
        id: UUID,
        suffix: String,
    ): Stored<VatEntry>? =
        jdbc
            .sql("select t.*, $TWINS as duplicates from vat_entry t where t.firm_id = ? and t.id = ?$suffix")
            .params(firmId, id)
            .query(rows::read)
            .optional()
            .orElse(null)

    override fun insert(entries: List<Stored<VatEntry>>) {
        batch.batchUpdate(INSERT, entries.map { MapSqlParameterSource(rows.columns(it)) }.toTypedArray())
    }

    override fun update(entry: Stored<VatEntry>) {
        jdbc.sql(UPDATE).params(rows.columns(entry)).update()
    }

    override fun delete(
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from vat_entry where firm_id = ? and id = ?").params(firmId, id).update()
    }

    override fun list(
        viewer: Viewer,
        query: EntryQuery,
    ): Slice<Stored<VatEntry>> {
        val filter = filter(viewer, query).add("t.status = :status", "status", query.common.status)
        val after = Cursors.decode(query.common.cursor)?.split('|')?.takeIf { it.size == 2 }
        val day = after?.let { runCatching { LocalDate.parse(it[0]) }.getOrNull() }
        val id = after?.let { runCatching { UUID.fromString(it[1]) }.getOrNull() }
        if (day != null && id != null) {
            filter.add("($SORT_DAY, t.id) > (:day, :after)", "day", Date.valueOf(day)).add("true", "after", id)
        }
        val limit = query.common.limit
        val found =
            jdbc
                .sql("select t.*, $TWINS as duplicates from vat_entry t where ${filter.where} order by $SORT_DAY, t.id limit :size")
                .params(filter.params + ("size" to limit + 1))
                .query(rows::read)
                .list()
        val last = found.take(limit).lastOrNull()
        val next = if (found.size > limit && last != null) Cursors.encode("${last.data.fields.documentDate ?: NO_DAY}|${last.id}") else null
        return Slice(found.take(limit), next)
    }

    override fun counts(
        viewer: Viewer,
        query: EntryQuery,
    ): Map<String, Int> = jdbc.countByStatus("vat_entry", filter(viewer, query))

    private fun filter(
        viewer: Viewer,
        query: EntryQuery,
    ): Filter {
        val filter =
            Filter(viewer)
                .common(query.common)
                .add("t.period_id = :period", "period", query.period)
                .add("t.ledger = :ledger", "ledger", query.ledger?.key)
                .add("t.source = :source", "source", query.source)
                .add(
                    "(position(lower(:text) in lower(t.document_number)) > 0 " +
                        "or position(lower(:text) in lower(coalesce(t.partner_name, ''))) > 0 " +
                        "or position(lower(:text) in lower(coalesce(t.partner_id, ''))) > 0)",
                    "text",
                    query.text,
                )
        if (query.duplicatesOnly) filter.add("t.status <> 'excluded' and $TWINS > 0")
        return filter
    }

    override fun ofPeriod(
        firmId: UUID,
        periodId: UUID,
        status: String,
    ): List<Stored<VatEntry>> =
        jdbc
            .sql(
                "select t.*, 0 as duplicates from vat_entry t where t.firm_id = ? and t.period_id = ? and t.status = ? order by $LEDGER_ORDER",
            ).params(firmId, periodId, status)
            .query(rows::read)
            .list()

    override fun documentPosted(
        firmId: UUID,
        documentId: UUID,
        ledger: Ledger,
    ): Boolean {
        jdbc
            .sql("select 1 from pg_advisory_xact_lock(hashtextextended(?, 0))")
            .param(documentId.toString())
            .query(Int::class.java)
            .single()
        return jdbc
            .sql("select exists (select 1 from vat_entry where firm_id = ? and source_id = ? and ledger = ? and status <> 'excluded')")
            .params(firmId, documentId, ledger.key)
            .query(Boolean::class.java)
            .single()
    }

    override fun earlier(
        firmId: UUID,
        entityId: UUID,
        periodId: UUID,
        month: YearMonth,
    ): List<EarlierDocument> =
        jdbc
            .sql(EARLIER)
            .param("firm", firmId)
            .param("entity", entityId)
            .param("current", periodId)
            .param("month", month.toString())
            .param("previous", month.minusMonths(1).toString())
            .param("first", month.minusMonths(EARLIER_MONTHS).toString())
            .query { rs, _ ->
                EarlierDocument(
                    Ledger.ofKey(rs.getString("ledger")) ?: error("unknown ledger"),
                    rs.getString("document_type"),
                    rs.getString("document_number"),
                    rs.getString("partner_id"),
                )
            }.list()

    private companion object {
        /** Entries without a date come last. */
        const val NO_DAY = "9999-12-31"
        const val SORT_DAY = "coalesce(t.document_date, date '$NO_DAY')"

        val INSERT =
            """
            insert into vat_entry (id, firm_id, client_id, entity_id, period_id, version, status, ledger, source, document_type,
                document_number, document_date, tax_event_date, branch, partner_id, partner_name, subject, operation_kind, expense_kind,
                amounts, source_id, source_version, import_id, needs_person, accept_duplicate, order_no, number_key, partner_key,
                created_at, updated_at, created_by)
            values (:id, :firm, :client, :entity, :period, :version, :status, :ledger, :source, :documentType,
                :documentNumber, :documentDate, :taxEventDate, :branch, :partnerId, :partnerName, :subject, :operationKind, :expenseKind,
                cast(:amounts as jsonb), :sourceId, :sourceVersion, :importId, :needsPerson, :acceptDuplicate, :orderNo, :numberKey,
                :partnerKey, :createdAt, :updatedAt, :createdBy)
            """.trimIndent()

        val UPDATE =
            """
            update vat_entry set version = :version, status = :status, ledger = :ledger, document_type = :documentType,
                document_number = :documentNumber, document_date = :documentDate, tax_event_date = :taxEventDate, branch = :branch,
                partner_id = :partnerId, partner_name = :partnerName, subject = :subject, operation_kind = :operationKind,
                expense_kind = :expenseKind, amounts = cast(:amounts as jsonb), needs_person = :needsPerson,
                accept_duplicate = :acceptDuplicate, number_key = :numberKey, partner_key = :partnerKey, updated_at = :updatedAt
            where firm_id = :firm and id = :id
            """.trimIndent()

        val EARLIER =
            """
            select distinct e.ledger, e.document_type, e.document_number, e.partner_id
            from vat_entry e join vat_period p on p.id = e.period_id and p.firm_id = e.firm_id
            where e.firm_id = :firm and e.entity_id = :entity and e.status = 'ready' and p.period >= :first and p.period < :month
              and ((e.ledger = 'sales' and p.period = :previous)
                   or exists (select 1 from vat_entry c where c.firm_id = e.firm_id and c.period_id = :current
                              and c.status = 'ready' and c.ledger = e.ledger and c.number_key = e.number_key))
            """.trimIndent()
    }
}
