package bg.taxfiller.practice.repository

import bg.taxfiller.practice.entity.RecordRow
import bg.taxfiller.practice.model.RecordTables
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

    override fun byClients(
        table: String,
        firmId: UUID,
        clientIds: Collection<UUID>,
    ): List<RecordRow> {
        if (clientIds.isEmpty()) return emptyList()
        return jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = ? and t.client_id = any(cast(? as uuid[]))")
            .params(firmId, clientIds.map { it.toString() }.toTypedArray())
            .query(::row)
            .list()
    }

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

    override fun referencing(
        table: String,
        firmId: UUID,
        entityId: UUID,
    ): Int =
        jdbc
            .sql("select count(*) from ${checked(table)} t where t.firm_id = :firm and $ENTITY_MATCH")
            .params(mapOf("firm" to firmId, "entity" to entityId.toString()))
            .query(Int::class.java)
            .single()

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
                "update ${checked(
                    table,
                )} set version = ?, status = ?, data = cast(? as jsonb), updated_at = ? where firm_id = ? and id = ?",
            ).params(row.version, row.status, row.data, Timestamp.from(row.updatedAt), row.firmId, row.id)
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
        return mapOf(
            "firm" to firmId,
            "status" to q.status,
            "client" to q.client,
            "entity" to q.entity?.toString(),
            "assignee" to q.assignee,
            "holder" to q.holder,
            "within" to q.expiringWithin,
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
            "and (cast(:q as text) is null or t.label ilike cast(:q as text)) " +
            "and (cast(:assignee as text) is null or $ASSIGNEE_MATCH) " +
            "and (cast(:holder as text) is null or t.data ->> 'holderId' = cast(:holder as text)) " +
            "and (cast(:within as integer) is null or $EXPIRING) " +
            "and (cast(:seeRestricted as boolean) or not $HIDDEN_CLIENT)"
    }

    private fun orderBy(sort: String?): String {
        val key = sort?.removePrefix("-") ?: return "t.created_at desc, t.id desc"
        val column = SORTS[key] ?: error("unchecked sort '$key'")
        val direction = if (sort.startsWith("-")) "desc" else "asc"
        return "$column $direction, t.id $direction"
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
        /**
         * `data` fields [withField] may match: a service's key, an engagement's service and proposal, a KEP's holder, a
         * portal access's contact.
         */
        val FIELDS = setOf("key", "serviceKey", "proposalId", "holderId", "contactId", "relatedContactId")

        /** `sort` keys the lists accept and their columns (`expiresOn`: ISO dates sort as text). */
        val SORTS =
            mapOf(
                "name" to "t.label",
                "createdAt" to "t.created_at",
                "updatedAt" to "t.updated_at",
                "status" to "t.status",
                "expiresOn" to "(t.data ->> 'expiresOn')",
            )

        /** An expiry (`data.expiresOn`, ISO date) today plus `:within` days or earlier; ISO dates compare as text. */
        private const val EXPIRING =
            "(t.data ->> 'expiresOn') <= to_char(current_date + cast(:within as integer), 'YYYY-MM-DD')"

        private const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"

        /** A fact's `entityId` or a contact role on the entity. */
        private const val ENTITY_MATCH =
            "(t.data ->> 'entityId' = cast(:entity as text) " +
                "or coalesce(t.data -> 'roles', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('entityId', cast(:entity as text))))"

        private const val ASSIGNEE_MATCH =
            "exists (select 1 from assignment a where a.firm_id = t.firm_id and a.client_id = t.client_id " +
                "and (a.data ->> 'leadId' = cast(:assignee as text) or a.data ->> 'backupId' = cast(:assignee as text) " +
                "or coalesce(a.data -> 'teamIds', '[]'::jsonb) @> jsonb_build_array(cast(:assignee as text))))"

        private const val HIDDEN_CLIENT =
            "exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
                "and ca.restricted and not (cast(:viewer as text) = any(ca.members)))"
    }
}
