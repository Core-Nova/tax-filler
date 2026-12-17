package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/**
 * A table with sealed columns (`<name>_enc` / `<name>_kid`), as the re-seal job walks it (AC09). The SQL fragments are
 * fixed here, never built from input. [from] joins `tax_case c` so the taxpayer is known; [key] orders the walk.
 */
class SealedTable(
    val name: String,
    val from: String,
    val key: String,
    val caseId: String,
    val columns: List<String>,
    val updateKey: String,
)

/** One row of a [SealedTable]: its key, case, taxpayer and sealed values by column name (`egn`, not `egn_enc`). */
data class SealedRow(
    val key: UUID,
    val caseId: UUID,
    val taxpayerId: UUID,
    val values: Map<String, EncryptedValue?>,
)

/**
 * Reads and rewrites the sealed columns of filing-service's tables for the re-seal job: rows with a value not sealed with
 * a taxpayer's data key, and a compare-and-set update that only succeeds when the row is unchanged since it was read.
 * The column names are part of each value's associated data (`<name>_enc`), so they are listed here, never derived.
 */
@Repository
class SealedColumnRepository(
    private val jdbc: JdbcClient,
) {
    /** Every table with sealed personal values. Remove the BG detail columns here with the CY10 contract step. */
    val tables: List<SealedTable> =
        listOf(
            SealedTable(
                "taxpayer_details",
                "taxpayer_details t join tax_case c on c.id = t.case_id",
                "t.case_id",
                "t.case_id",
                listOf("details", "egn", "iban", "address", "children", "spouse", "repaired_home"),
                "case_id",
            ),
            SealedTable("tax_case", "tax_case c", "c.id", "c.id", listOf("status_note"), "id"),
            SealedTable(
                "case_history",
                "case_history h join tax_case c on c.id = h.case_id",
                "h.id",
                "h.case_id",
                listOf("old", "new"),
                "id",
            ),
            SealedTable(
                "document_request_item",
                "document_request_item i join document_request r on r.id = i.request_id join tax_case c on c.id = r.case_id",
                "i.id",
                "r.case_id",
                listOf("note"),
                "id",
            ),
        )

    /** Up to [limit] rows of [table] after [after] (by key) with at least one value not sealed with a data key. */
    fun rowsNotOnDataKeys(
        table: SealedTable,
        after: UUID,
        limit: Int,
    ): List<SealedRow> {
        val alias = table.key.substringBefore('.')
        val selected = table.columns.joinToString(", ") { "$alias.${it}_enc as ${it}_enc, $alias.${it}_kid as ${it}_kid" }
        val pending = table.columns.joinToString(" or ") { "($alias.${it}_kid is not null and $alias.${it}_kid not like 'dek:%')" }
        val sql =
            """select ${table.key} as row_key, ${table.caseId} as case_id, c.taxpayer_id as taxpayer_id, $selected
               from ${table.from} where ($pending) and ${table.key} > ? order by ${table.key} limit ?"""
        return jdbc
            .sql(sql)
            .params(after, limit)
            .query { rs, _ -> rowOf(rs, table) }
            .list()
    }

    /** Writes [new] over the values of [row] when they are still those read; false when the row changed meanwhile. */
    fun replace(
        table: SealedTable,
        row: SealedRow,
        new: Map<String, EncryptedValue?>,
    ): Boolean {
        val sets = table.columns.joinToString(", ") { "${it}_enc = ?, ${it}_kid = ?" }
        val unchanged = table.columns.joinToString(" and ") { "${it}_enc is not distinct from ? and ${it}_kid is not distinct from ?" }
        val params = ArrayList<Any?>()
        table.columns.forEach {
            params += new[it]?.payload
            params += new[it]?.keyId
        }
        params += row.key
        table.columns.forEach {
            params += row.values[it]?.payload
            params += row.values[it]?.keyId
        }
        return jdbc
            .sql("update ${table.name} set $sets where ${table.updateKey} = ? and $unchanged")
            .params(params)
            .update() == 1
    }

    private fun rowOf(
        rs: ResultSet,
        table: SealedTable,
    ): SealedRow =
        SealedRow(
            rs.getObject("row_key", UUID::class.java),
            rs.getObject("case_id", UUID::class.java),
            rs.getObject("taxpayer_id", UUID::class.java),
            table.columns.associateWith { name -> rs.getString("${name}_enc")?.let { EncryptedValue(rs.getString("${name}_kid"), it) } },
        )
}
