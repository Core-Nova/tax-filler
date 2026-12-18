package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.RecordRow
import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.RecordTables
import bg.taxfiller.records.DuplicateRecordException
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/**
 * The record tables over JDBC. Table names come from [RecordTables] only; sort columns from [SORTS] only. `q` matches
 * the keyed indexes of the owners (`data.ownerIndex`), never a name or an identifier in the clear.
 */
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

    override fun ofClient(
        table: String,
        firmId: UUID,
        clientId: UUID,
        statuses: Set<String>,
    ): List<RecordRow> =
        jdbc
            .sql("select $COLUMNS from ${checked(table)} t where t.firm_id = :firm and t.client_id = :client and t.status in (:statuses)")
            .param("firm", firmId)
            .param("client", clientId)
            .param("statuses", statuses.toList())
            .query(::row)
            .list()

    override fun insert(
        table: String,
        row: RecordRow,
    ) {
        try {
            insertRow(table, row)
        } catch (e: DuplicateKeyException) {
            // a unique index (aml_file_open: one open file per client) lost a race the rules' own check could not see
            throw DuplicateRecordException()
        }
    }

    private fun insertRow(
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
            "rating" to f.rating,
            "dueBefore" to f.dueBefore?.toString(),
            "ownerIndexes" to filter.ownerIndexes?.joinToString(","),
            "viewer" to filter.viewerSub,
            "seeRestricted" to filter.seeRestricted,
        )
    }

    private fun where(withStatus: Boolean): String {
        val status = if (withStatus) "and (cast(:status as text) is null or t.status = cast(:status as text)) " else ""
        return "t.firm_id = :firm $status" +
            "and (cast(:client as uuid) is null or t.client_id = cast(:client as uuid)) " +
            "and (cast(:rating as text) is null or t.data ->> 'rating' = cast(:rating as text)) " +
            "and (cast(:dueBefore as text) is null or t.data ->> 'nextReview' < cast(:dueBefore as text)) " +
            "and (cast(:ownerIndexes as text) is null or " +
            "jsonb_exists_any(t.data -> 'ownerIndex', string_to_array(cast(:ownerIndexes as text), ','))) " +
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
        /** `sort` keys the list accepts and their columns (`nextReview`: ISO dates sort as text; ratings low < medium < high). */
        val SORTS =
            mapOf(
                "createdAt" to "t.created_at",
                "updatedAt" to "t.updated_at",
                "status" to "t.status",
                "nextReview" to "(t.data ->> 'nextReview')",
                "rating" to "array_position(array['low','medium','high'], t.data ->> 'rating')",
            )

        private const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"

        private const val HIDDEN_CLIENT =
            "exists (select 1 from client_access ca where ca.firm_id = t.firm_id and ca.client_id = t.client_id " +
                "and ca.restricted and not (cast(:viewer as text) = any(ca.members)))"
    }
}

/** `sealed_content` over JDBC. */
class JdbcSealedStore(
    private val jdbc: JdbcClient,
) : SealedStore {
    override fun put(row: SealedRow) {
        jdbc
            .sql(
                "insert into sealed_content (firm_id, record_type, record_id, key_id, payload) values (?, ?, ?, ?, ?) " +
                    "on conflict (firm_id, record_type, record_id) do update set key_id = excluded.key_id, payload = excluded.payload",
            ).params(row.firmId, row.recordType, row.recordId, row.keyId, row.payload)
            .update()
    }

    override fun delete(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    ) {
        jdbc
            .sql("delete from sealed_content where firm_id = ? and record_type = ? and record_id = ?")
            .params(firmId, recordType, recordId)
            .update()
    }

    override fun find(
        firmId: UUID,
        recordType: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedRow> {
        if (ids.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select firm_id, record_type, record_id, key_id, payload from sealed_content " +
                    "where firm_id = :firm and record_type = :type and record_id in (:ids)",
            ).param("firm", firmId)
            .param("type", recordType)
            .param("ids", ids.toList())
            .query { rs, _ ->
                SealedRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getString("record_type"),
                    rs.getObject("record_id", UUID::class.java),
                    rs.getString("key_id"),
                    rs.getString("payload"),
                )
            }.list()
            .associateBy { it.recordId }
    }
}
