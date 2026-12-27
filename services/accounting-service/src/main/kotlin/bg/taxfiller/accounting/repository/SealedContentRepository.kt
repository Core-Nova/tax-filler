package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.entity.SealedRow
import bg.taxfiller.accounting.entity.SealedValue
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** The sealed fields of records (`sealed_content`), in the firm's transaction. No value is read here that is not sealed. */
interface SealedContentStore {
    fun find(
        firmId: UUID,
        type: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedValue>

    fun put(row: SealedRow)

    fun delete(
        firmId: UUID,
        type: String,
        id: UUID,
    )
}

/**
 * What the re-seal job reads and writes. [due] and [usage] read across firms through the select-only policy
 * `sealed_content_reseal` (`app.sweep = 'reseal'`, transaction-local); [replace] runs in the row's own firm transaction.
 */
interface ResealStore {
    fun due(
        activeKeyId: String,
        after: SealedRow?,
        limit: Int,
    ): List<SealedRow>

    fun usage(): Map<String, Long>

    /** Replaces what [row] holds with [value] only if it still holds what was read; false otherwise. */
    fun replace(
        row: SealedRow,
        value: SealedValue,
    ): Boolean
}

class JdbcSealedContentRepository(
    private val jdbc: JdbcClient,
) : SealedContentStore,
    ResealStore {
    override fun find(
        firmId: UUID,
        type: String,
        ids: Collection<UUID>,
    ): Map<UUID, SealedValue> =
        if (ids.isEmpty()) {
            emptyMap()
        } else {
            jdbc
                .sql("select * from sealed_content where firm_id = :firm and record_type = :type and record_id in (:ids)")
                .param("firm", firmId)
                .param("type", type)
                .param("ids", ids.toList())
                .query { rs, _ -> row(rs) }
                .list()
                .associate { it.recordId to it.value }
        }

    override fun put(row: SealedRow) {
        jdbc
            .sql(
                "insert into sealed_content (firm_id, record_type, record_id, key_id, payload) values (?, ?, ?, ?, ?) " +
                    "on conflict (firm_id, record_type, record_id) do update set key_id = excluded.key_id, payload = excluded.payload",
            ).params(row.firmId, row.recordType, row.recordId, row.value.keyId, row.value.payload)
            .update()
    }

    override fun delete(
        firmId: UUID,
        type: String,
        id: UUID,
    ) {
        jdbc.sql("delete from sealed_content where firm_id = ? and record_type = ? and record_id = ?").params(firmId, type, id).update()
    }

    override fun due(
        activeKeyId: String,
        after: SealedRow?,
        limit: Int,
    ): List<SealedRow> {
        openAcrossFirms()
        return jdbc
            .sql(
                "select * from sealed_content where key_id <> ? and (firm_id, record_type, record_id) > (?, ?, ?) " +
                    "order by firm_id, record_type, record_id limit ?",
            ).params(activeKeyId, after?.firmId ?: NONE, after?.recordType.orEmpty(), after?.recordId ?: NONE, limit)
            .query { rs, _ -> row(rs) }
            .list()
    }

    override fun usage(): Map<String, Long> {
        openAcrossFirms()
        return jdbc
            .sql("select key_id, count(*) as n from sealed_content group by key_id")
            .query { rs, _ -> rs.getString("key_id") to rs.getLong("n") }
            .list()
            .toMap()
    }

    override fun replace(
        row: SealedRow,
        value: SealedValue,
    ): Boolean =
        jdbc
            .sql(
                "update sealed_content set key_id = ?, payload = ? " +
                    "where firm_id = ? and record_type = ? and record_id = ? and key_id = ? and payload = ?",
            ).params(value.keyId, value.payload, row.firmId, row.recordType, row.recordId, row.value.keyId, row.value.payload)
            .update() == 1

    private fun openAcrossFirms() {
        jdbc.sql("select set_config('app.sweep', 'reseal', true)").query(String::class.java).single()
    }

    private fun row(rs: ResultSet) =
        SealedRow(
            rs.uuid("firm_id"),
            rs.getString("record_type"),
            rs.uuid("record_id"),
            SealedValue(rs.getString("key_id"), rs.getString("payload")),
        )

    private companion object {
        val NONE = UUID(0L, 0L)
    }
}
