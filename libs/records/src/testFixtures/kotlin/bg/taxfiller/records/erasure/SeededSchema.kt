package bg.taxfiller.records.erasure

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** One column as the real schema has it. */
data class SeedColumn(
    val name: String,
    val type: String,
    val required: Boolean,
)

/** What [SeededSchema] put into one table for one firm and client group: the row's columns as text. */
typealias SeededRow = Map<String, String?>

/**
 * Fills every table of a service with one row per firm and client group, from the real schema: required columns get a
 * value of their type, `firm_id` and `client_id` the ones asked for, foreign keys the row seeded before. [values] gives
 * the rest, as SQL expressions per `table.column`: what a check constraint wants, or a link that is no foreign key
 * (`{job.id}` is the id seeded into `job` for the same client group). Synthetic data only.
 */
class SeededSchema(
    private val jdbc: JdbcClient,
    private val values: Map<String, String> = emptyMap(),
) {
    /** Tables of the schema with their columns. */
    val tables: Map<String, List<SeedColumn>> =
        jdbc
            .sql(
                """
                select c.table_name, c.column_name, c.udt_name, c.is_nullable = 'NO' and c.column_default is null and c.is_identity = 'NO'
                  from information_schema.columns c
                  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
                 where c.table_schema = current_schema() and t.table_type = 'BASE TABLE' and c.is_generated = 'NEVER'
                 order by c.table_name, c.ordinal_position
                """.trimIndent(),
            ).query { rs, _ -> rs.getString(1) to SeedColumn(rs.getString(2), rs.getString(3), rs.getBoolean(4)) }
            .list()
            .groupBy({ it.first }, { it.second })

    /** Foreign keys: `table.column` to `table.column`. */
    private val references: Map<String, String> =
        jdbc
            .sql(
                """
                select k.conrelid::regclass::text || '.' || a.attname, k.confrelid::regclass::text || '.' || b.attname
                  from pg_constraint k
                  join lateral unnest(k.conkey, k.confkey) as u(col, ref) on true
                  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.col
                  join pg_attribute b on b.attrelid = k.confrelid and b.attnum = u.ref
                 where k.contype = 'f' and k.connamespace = current_schema()::regnamespace
                """.trimIndent(),
            ).query { rs, _ -> bare(rs.getString(1)) to bare(rs.getString(2)) }
            .list()
            .toMap()

    /**
     * Seeds [names] in an order that has referred rows first, and answers the rows; what they refer to outside [names] is
     * taken from [known]. The firm is bound by the caller.
     */
    fun seed(
        names: Collection<String>,
        firm: UUID,
        client: UUID,
        known: Map<String, SeededRow> = emptyMap(),
    ): Map<String, SeededRow> {
        val rows = (known - names.toSet()).toMutableMap()
        var open = names.toList()
        while (open.isNotEmpty()) {
            val ready = open.filter { table -> needs(table).none { it != table && it in open } }
            check(ready.isNotEmpty()) { "tables that wait for each other: $open" }
            ready.forEach { rows[it] = insert(it, firm, client, rows) }
            open = open - ready.toSet()
        }
        return rows.filterKeys { it in names }
    }

    private fun needs(table: String): Set<String> =
        filled(table).flatMapTo(mutableSetOf()) { column ->
            val given = values["$table.${column.name}"]
            if (given != null) LINK.findAll(given).map { it.groupValues[1] }.toList() else listOfNotNull(parentOf(table, column))
        }

    private fun parentOf(
        table: String,
        column: SeedColumn,
    ): String? = references["$table.${column.name}"]?.substringBefore('.')

    /** The columns a row gets a value for: required ones, the scope, and whatever [values] names. */
    private fun filled(table: String): List<SeedColumn> =
        tables.getValue(table).filter { it.required || it.name in SCOPE || "$table.${it.name}" in values }

    private fun insert(
        table: String,
        firm: UUID,
        client: UUID,
        rows: Map<String, SeededRow>,
    ): SeededRow {
        val columns = filled(table)
        val expressions = columns.map { expression(table, it, firm to client, rows) }
        val all = tables.getValue(table).joinToString { "${it.name}::text" }
        val sql = "insert into $table (${columns.joinToString { it.name }}) values (${expressions.joinToString()}) returning $all"
        return jdbc
            .sql(sql)
            .query { rs, _ -> tables.getValue(table).mapIndexed { i, column -> column.name to rs.getString(i + 1) }.toMap() }
            .single()
    }

    private fun expression(
        table: String,
        column: SeedColumn,
        scope: Pair<UUID, UUID>,
        rows: Map<String, SeededRow>,
    ): String {
        val given = values["$table.${column.name}"]
        if (given != null) return linked(given, scope, rows)
        val parent = references["$table.${column.name}"]
        return when {
            column.name == "firm_id" -> "'${scope.first}'"
            column.name == "client_id" -> "'${scope.second}'"
            parent != null -> "'${rows.getValue(parent.substringBefore('.')).getValue(parent.substringAfter('.'))}'"
            else -> DEFAULTS[column.type] ?: error("no value for $table.${column.name} of type ${column.type}: name one")
        }
    }

    private fun linked(
        given: String,
        scope: Pair<UUID, UUID>,
        rows: Map<String, SeededRow>,
    ): String =
        LINK
            .replace(given) { "'${rows.getValue(it.groupValues[1]).getValue(it.groupValues[2])}'" }
            .replace("{firm}", "'${scope.first}'")
            .replace("{client}", "'${scope.second}'")

    private companion object {
        val SCOPE = setOf("firm_id", "client_id")
        val LINK = Regex("""\{(\w+)\.(\w+)}""")
        val DEFAULTS =
            mapOf(
                "uuid" to "gen_random_uuid()",
                "text" to "'seed-' || gen_random_uuid()",
                "bpchar" to "'EUR'",
                "bool" to "false",
                "int2" to "1",
                "int4" to "1",
                "int8" to "1",
                "numeric" to "1",
                "jsonb" to "'{}'::jsonb",
                "timestamptz" to "timestamptz '2020-01-02 08:00+00'",
                "date" to "date '2026-01-15'",
                "time" to "time '09:00'",
                "bytea" to "'\\x01'::bytea",
                "_text" to "'{}'::text[]",
                "_uuid" to "'{}'::uuid[]",
            )

        fun bare(name: String) = name.replace("\"", "").let { it.split('.').takeLast(2).joinToString(".") }
    }
}
