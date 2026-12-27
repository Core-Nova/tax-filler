package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.model.PenaltyRisk
import bg.taxfiller.work.model.RecordTables
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** The record tables over JDBC. Table names come from [RecordTables] only; sort columns from [SORTS] only. */
class JdbcRecordRepository(
    private val jdbc: JdbcClient,
) : RecordReader,
    RecordWriter {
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
            "select $COLUMNS from ${checked(table)} t where ${where(withStatus = true)} " +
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
            .sql("select t.status, count(*) as n from ${checked(table)} t where ${where(withStatus = false)} group by t.status")
            .params(params(firmId, filter))
            .query { rs, _ -> rs.getString("status") to rs.getInt("n") }
            .list()
            .toMap()

    override fun withField(
        table: String,
        firmId: UUID,
        field: String,
        value: String,
    ): List<RecordRow> {
        require(field in FIELDS) { "not a searchable field: $field" }
        return jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.data ->> '$field' = ? order by t.created_at, t.id")
            .params(firmId, value)
            .query(::row)
            .list()
    }

    override fun withItem(
        table: String,
        firmId: UUID,
        clientId: UUID,
        itemId: UUID,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.client_id = ? " +
                    "and t.data -> 'items' @> cast(? as jsonb) order by t.created_at, t.id",
            ).params(firmId, clientId, """[{"id":"$itemId"}]""")
            .query(::row)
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
            "entity" to f.entity?.toString(),
            "assignee" to f.assignee,
            "job" to f.job?.toString(),
            "period" to f.period,
            "due" to f.due,
            "from" to f.from,
            "to" to f.to,
            "week" to f.week,
            "dueFrom" to f.dueFrom,
            "dueTo" to f.dueTo,
            "coveredFor" to f.coveredFor,
            "kind" to f.kind,
            "q" to q.q?.let { "%" + it.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%" },
            "viewer" to filter.viewerSub,
            "seeRestricted" to filter.seeRestricted,
        )
    }

    private fun where(withStatus: Boolean): String {
        val status = if (withStatus) "and (cast(:status as text) is null or t.status = cast(:status as text)) " else ""
        return "t.firm_id = :firm $status" +
            "and (cast(:client as uuid) is null or t.client_id = cast(:client as uuid)) " +
            "and (cast(:entity as text) is null or $ENTITY_MATCH) " +
            "and (cast(:job as text) is null or t.data ->> 'jobId' = cast(:job as text)) " +
            "and (cast(:period as text) is null or t.data ->> 'period' = cast(:period as text)) " +
            "and (cast(:due as text) is null or t.data ->> 'due' = cast(:due as text)) " +
            "and (cast(:from as text) is null or substr(t.data ->> 'start', 1, 10) >= cast(:from as text)) " +
            "and (cast(:to as text) is null or substr(t.data ->> 'start', 1, 10) <= cast(:to as text)) " +
            "and (cast(:week as text) is null or t.data ->> 'week' = cast(:week as text)) " +
            "and (cast(:dueFrom as text) is null or t.data ->> 'due' >= cast(:dueFrom as text)) " +
            "and (cast(:dueTo as text) is null or t.data ->> 'due' <= cast(:dueTo as text)) " +
            "and (cast(:coveredFor as text) is null or t.data ->> 'coveredFor' = cast(:coveredFor as text)) " +
            "and (cast(:kind as text) is null or t.data ->> 'kind' = cast(:kind as text)) " +
            "and (cast(:q as text) is null or t.label ilike cast(:q as text)) " +
            "and (cast(:assignee as text) is null or $ASSIGNEE_MATCH) " +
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
    ): RecordRow = readRow(rs)

    companion object {
        /** The columns [readRow] reads, from a record table aliased `t`. */
        const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"

        /** One record row of [COLUMNS]. */
        fun readRow(rs: ResultSet): RecordRow =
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

        /**
         * `data` fields [withField] may match: the job of a task, request, approval or time entry, a job's engagement, the
         * member of a slot, time entry or timesheet, the entity of a deadline, (AF58-AF60) the return's case of a job,
         * request or approval and a job's client group.
         */
        val FIELDS = setOf("jobId", "engagementId", "memberId", "entityId", "caseId", "clientId", "registrationId")

        /** `sort` keys the lists accept and their columns (`due`: ISO dates sort as text). */
        val SORTS =
            mapOf(
                "name" to "t.label",
                "createdAt" to "t.created_at",
                "updatedAt" to "t.updated_at",
                "status" to "t.status",
                "due" to "(t.data ->> 'due')",
                "start" to "(t.data ->> 'start')",
                "date" to "(t.data ->> 'date')",
                "risk" to PenaltyRisk.SQL,
            )

        /** A job's preparer or reviewer, a task's assignee, a meeting's host, a slot's member, a letter's owner. */
        private const val ASSIGNEE_MATCH =
            "(t.data ->> 'preparerId' = cast(:assignee as text) or t.data ->> 'reviewerId' = cast(:assignee as text) " +
                "or t.data ->> 'assigneeId' = cast(:assignee as text) or t.data ->> 'hostId' = cast(:assignee as text) " +
                "or t.data ->> 'memberId' = cast(:assignee as text) or t.data ->> 'ownerId' = cast(:assignee as text))"

        /** The record's entity, or one of a request's entities. */
        private const val ENTITY_MATCH =
            "(t.data ->> 'entityId' = cast(:entity as text) " +
                "or jsonb_exists(coalesce(t.data -> 'entityIds', '[]'::jsonb), cast(:entity as text)))"

        private const val HIDDEN_CLIENT =
            "exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
                "and ca.restricted and not (cast(:viewer as text) = any(ca.members)))"
    }
}
