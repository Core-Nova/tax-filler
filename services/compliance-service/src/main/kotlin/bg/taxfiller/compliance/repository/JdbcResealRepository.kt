package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.RecordTables
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/**
 * What the re-seal job (P07) reads and writes. [due] and [usage] read across firms through the select-only policy
 * `sealed_content_reseal` (`app.sweep = 'reseal'`, transaction-local, V3); [replace] and [setIndex] run in the row's
 * own firm transaction. No value is read here that is not sealed.
 */
interface ResealStore {
    /** Up to [limit] sealed rows not on [activeKeyId], after [after] (null: from the start), in key order. */
    fun due(
        activeKeyId: String,
        after: SealedRow?,
        limit: Int,
    ): List<SealedRow>

    /** Rows per key id, across firms. */
    fun usage(): Map<String, Long>

    /** Replaces [row] with [keyId] and [payload] only if it still holds what was read; false otherwise. */
    fun replace(
        row: SealedRow,
        keyId: String,
        payload: String,
    ): Boolean

    /** Sets the keyed indexes [field] (a JSON array, [values]) of record [id] in [table] when the record has them (never adds them). */
    fun setIndex(
        table: String,
        firmId: UUID,
        id: UUID,
        field: String,
        values: String,
    )
}

class JdbcResealRepository(
    private val jdbc: JdbcClient,
) : ResealStore {
    override fun due(
        activeKeyId: String,
        after: SealedRow?,
        limit: Int,
    ): List<SealedRow> {
        openAcrossFirms()
        return jdbc
            .sql(
                "select firm_id, record_type, record_id, key_id, payload from sealed_content " +
                    "where key_id <> ? and (firm_id, record_type, record_id) > (?, ?, ?) " +
                    "order by firm_id, record_type, record_id limit ?",
            ).params(activeKeyId, after?.firmId ?: NONE, after?.recordType.orEmpty(), after?.recordId ?: NONE, limit)
            .query { rs, _ ->
                SealedRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getString("record_type"),
                    rs.getObject("record_id", UUID::class.java),
                    rs.getString("key_id"),
                    rs.getString("payload"),
                )
            }.list()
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
        keyId: String,
        payload: String,
    ): Boolean =
        jdbc
            .sql(
                "update sealed_content set key_id = ?, payload = ? " +
                    "where firm_id = ? and record_type = ? and record_id = ? and key_id = ? and payload = ?",
            ).params(keyId, payload, row.firmId, row.recordType, row.recordId, row.keyId, row.payload)
            .update() == 1

    override fun setIndex(
        table: String,
        firmId: UUID,
        id: UUID,
        field: String,
        values: String,
    ) {
        require(table in RecordTables.ALL) { "unknown table" }
        jdbc
            .sql(
                "update $table set data = jsonb_set(data, array[cast(? as text)], cast(? as jsonb)) " +
                    "where firm_id = ? and id = ? and (data -> cast(? as text)) is not null",
            ).params(field, values, firmId, id, field)
            .update()
    }

    private fun openAcrossFirms() {
        jdbc.sql("select set_config('app.sweep', 'reseal', true)").query(String::class.java).single()
    }

    private companion object {
        val NONE = UUID(0L, 0L)
    }
}
