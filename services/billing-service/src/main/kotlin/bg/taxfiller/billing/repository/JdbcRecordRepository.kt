package bg.taxfiller.billing.repository

import bg.taxfiller.billing.entity.RecordRow
import bg.taxfiller.billing.model.InvoiceTotal
import bg.taxfiller.billing.model.RecordTables
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/**
 * The record tables over JDBC. Table names come from [RecordTables] only; sort columns from [SORTS] only. `q` matches
 * the start of an invoice number, or words of an extra work's description.
 */
class JdbcRecordRepository(
    private val jdbc: JdbcClient,
) : RecordReader,
    RecordWriter,
    InvoiceLinks,
    InvoiceTotalsReader {
    override fun totals(
        firmId: UUID,
        ids: List<UUID>,
        viewerSub: String,
        seeRestricted: Boolean,
    ): List<InvoiceTotal> =
        jdbc
            .sql(
                "select t.id, t.data -> 'total' ->> 'amount' as amount, t.data -> 'total' ->> 'currency' as currency, " +
                    "t.data -> 'paid' ->> 'amount' as paid, " +
                    // an invoice credited before `credited` was kept (V50) was credited in full
                    "case when t.status = 'credited' then t.data -> 'total' ->> 'amount' " +
                    "else t.data -> 'credited' ->> 'amount' end as credited " +
                    "from invoice t where t.firm_id = :firm and t.id in (:ids) and t.status <> 'draft' " +
                    "and t.data -> 'total' ->> 'amount' is not null and t.data -> 'total' ->> 'currency' is not null " +
                    "and (cast(:seeRestricted as boolean) or not exists (select 1 from client_access ca where ca.firm_id = t.firm_id " +
                    "and ca.client_id = t.client_id and ca.restricted and not (cast(:viewer as text) = any(ca.members)))) " +
                    "order by t.id",
            ).param("firm", firmId)
            .param("ids", ids)
            .param("seeRestricted", seeRestricted)
            .param("viewer", viewerSub)
            .query(::total)
            .list()

    private fun total(
        rs: ResultSet,
        row: Int,
    ): InvoiceTotal {
        val credited = rs.getString("credited")?.let(::BigDecimal) ?: InvoiceTotal.NO_PAYMENT
        return InvoiceTotal(
            rs.getObject("id", UUID::class.java),
            BigDecimal(rs.getString("amount")) - credited,
            rs.getString("currency"),
            rs.getString("paid")?.let(::BigDecimal) ?: InvoiceTotal.NO_PAYMENT,
            credited,
        )
    }

    override fun find(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow? = one(table, firmId, id, "")

    override fun findForUpdate(
        table: String,
        firmId: UUID,
        id: UUID,
    ): RecordRow? = one(table, firmId, id, " for update")

    private fun one(
        table: String,
        firmId: UUID,
        id: UUID,
        suffix: String,
    ): RecordRow? =
        jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.id = ?$suffix")
            .params(firmId, id)
            .query(::row)
            .optional()
            .orElse(null)

    override fun page(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): List<RecordRow> {
        val sql =
            "select $COLUMNS from ${checked(table)} t where ${where(table, withStatus = true)} " +
                "order by ${orderBy(filter.query.sort)} limit :limit offset :offset"
        return jdbc
            .sql(sql)
            .params(params(firmId, filter) + mapOf("limit" to filter.query.limit + 1, "offset" to filter.offset))
            .query(::row)
            .list()
    }

    override fun counts(
        table: String,
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Int> =
        jdbc
            .sql("select t.status, count(*) as n from ${checked(table)} t where ${where(table, withStatus = false)} group by t.status")
            .params(params(firmId, filter))
            .query { rs, _ -> rs.getString("status") to rs.getInt("n") }
            .list()
            .toMap()

    override fun draftsCarrying(
        firmId: UUID,
        extraWorkId: UUID,
        exceptInvoice: UUID?,
    ): List<UUID> =
        jdbc
            .sql(
                "select t.id from invoice t where t.firm_id = :firm and t.status = 'draft' " +
                    "and (cast(:except as uuid) is null or t.id <> cast(:except as uuid)) " +
                    "and t.data -> 'lines' @> jsonb_build_array(jsonb_build_object('extraWorkId', cast(:work as text)))",
            ).param("firm", firmId)
            .param("except", exceptInvoice)
            .param("work", extraWorkId.toString())
            .query { rs, _ -> rs.getObject("id", UUID::class.java) }
            .list()

    override fun insert(
        table: String,
        row: RecordRow,
    ) {
        jdbc
            .sql(
                "insert into ${checked(table)} (id, firm_id, client_id, version, status, data, created_at, updated_at) " +
                    "values (?, ?, ?, ?, ?, cast(? as jsonb), ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.clientId,
                row.version,
                row.status,
                row.data,
                Timestamp.from(row.createdAt),
                Timestamp.from(row.updatedAt),
            ).update()
    }

    override fun update(
        table: String,
        row: RecordRow,
    ) {
        jdbc
            .sql(
                "update ${checked(table)} set client_id = ?, version = ?, status = ?, data = cast(? as jsonb), updated_at = ? " +
                    "where firm_id = ? and id = ?",
            ).params(row.clientId, row.version, row.status, row.data, Timestamp.from(row.updatedAt), row.firmId, row.id)
            .update()
    }

    override fun delete(
        table: String,
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from ${checked(table)} where firm_id = ? and id = ?").params(firmId, id).update()
    }

    private fun params(
        firmId: UUID,
        filter: ListFilter,
    ): Map<String, Any?> {
        val q = filter.query
        val f = q.filters
        return mapOf(
            "firm" to firmId,
            "status" to q.status,
            "client" to f.client,
            "kind" to f.kind,
            "period" to f.period,
            "q" to q.q,
            "viewer" to filter.viewerSub,
            "seeRestricted" to filter.seeRestricted,
        )
    }

    private fun where(
        table: String,
        withStatus: Boolean,
    ): String {
        val status = if (withStatus) "and (cast(:status as text) is null or t.status = cast(:status as text)) " else ""
        return "t.firm_id = :firm $status" +
            "and (cast(:client as uuid) is null or t.client_id = cast(:client as uuid)) " +
            "and (cast(:kind as text) is null or t.data ->> 'kind' = cast(:kind as text)) " +
            "and (cast(:period as text) is null or t.data ->> 'period' = cast(:period as text)) " +
            "and (cast(:q as text) is null or ${TEXT_MATCH.getValue(table)}) " +
            "and (cast(:seeRestricted as boolean) or not $HIDDEN_CLIENT)"
    }

    private fun orderBy(sort: String?): String {
        val key = sort?.removePrefix("-") ?: return "t.created_at desc, t.id desc"
        val column = SORTS[key] ?: error("unchecked sort '$key'")
        val direction = if (sort.startsWith("-")) "desc" else "asc"
        return "$column $direction nulls last, t.id $direction"
    }

    private fun checked(table: String): String {
        require(table in RecordTables.ALL) { "not a record table: $table" }
        return table
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): RecordRow =
        RecordRow(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            version = rs.getInt("version"),
            status = rs.getString("status"),
            data = rs.getString("data"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )

    companion object {
        /** `sort` keys the lists accept and their columns (ISO dates, periods and ten-digit numbers sort as text). */
        val SORTS =
            mapOf(
                "createdAt" to "t.created_at",
                "updatedAt" to "t.updated_at",
                "status" to "t.status",
                "number" to "(t.data ->> 'number')",
                "issueDate" to "(t.data ->> 'issueDate')",
                "dueDate" to "(t.data ->> 'dueDate')",
                "period" to "(t.data ->> 'period')",
                "workDate" to "(t.data ->> 'workDate')",
            )

        /** What `q` matches per table: the start of an invoice number; a part of an extra work's description (case ignored). */
        private val TEXT_MATCH =
            mapOf(
                RecordTables.INVOICE to "starts_with(coalesce(t.data ->> 'number', ''), cast(:q as text))",
                RecordTables.EXTRA_WORK to "strpos(lower(coalesce(t.data ->> 'description', '')), lower(cast(:q as text))) > 0",
            )

        private const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"

        private const val HIDDEN_CLIENT =
            "exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
                "and ca.restricted and not (cast(:viewer as text) = any(ca.members)))"
    }
}

/**
 * [InvoiceNumberSeries] over `invoice_number_series`: an upsert that returns the number it took, the first one from
 * `billing_settings`. A transaction-scoped advisory lock per firm keeps a change of the first number and the first issue
 * apart.
 */
class JdbcInvoiceNumberSeries(
    private val jdbc: JdbcClient,
) : InvoiceNumberSeries {
    override fun next(firmId: UUID): Long {
        lock(firmId)
        return jdbc
            .sql(
                "insert into invoice_number_series (firm_id, last_number) values (:firm, coalesce((select s.first_invoice_number " +
                    "from billing_settings s where s.firm_id = :firm), 1)) on conflict (firm_id) do update " +
                    "set last_number = invoice_number_series.last_number + 1 returning last_number",
            ).param("firm", firmId)
            .query(Long::class.java)
            .single()
    }

    override fun started(firmId: UUID): Boolean =
        jdbc
            .sql("select count(*) from invoice_number_series where firm_id = ?")
            .param(firmId)
            .query(Int::class.java)
            .single() > 0

    override fun lock(firmId: UUID) {
        jdbc
            .sql("select pg_advisory_xact_lock(hashtext(?))")
            .param("billing.invoice-series:$firmId")
            .query { _, _ -> 1 }
            .list()
    }
}
