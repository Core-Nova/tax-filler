package bg.taxfiller.records.erasure

import bg.taxfiller.common.ErasedScope
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/**
 * The checks every service runs over its own [plan] (V48): the tables come from the real schema, not from a list kept in
 * a test, so a table added later fails here until somebody decides what a deletion does with it.
 */
class ErasureCoverage(
    private val jdbc: JdbcClient,
    private val tx: TransactionTemplate,
    private val plan: ErasurePlan,
    seeds: Map<String, String> = emptyMap(),
) {
    private val schema = SeededSchema(jdbc, seeds)
    private val covered = plan.rules.filterNot { it is Stays }.map { it.table }

    /** What is wrong with the plan, in words; empty when every table has a rule and every firm-owned one is guarded. */
    fun problems(): List<String> {
        val ruled = plan.rules.map { it.table }.toSet()
        val missing = (schema.tables.keys - ruled).map { "$it: no rule, say what the deletion of a firm does with it" }
        val gone = (ruled - schema.tables.keys).map { "$it: a rule for a table that does not exist" }
        val firmOwned = schema.tables.filterValues { columns -> columns.any { it.name == "firm_id" && it.type == "uuid" } }.keys
        val kept =
            plan.rules
                .filterIsInstance<Stays>()
                .map { it.table }
                .toSet()
        val open = (firmOwned - kept - guarded()).map { "$it: no trigger refuse_erased_scope" }
        val clients = schema.tables.filterValues { columns -> columns.any { it.name == "client_id" } }.keys
        val unguardedClients =
            (clients.intersect(firmOwned) - kept - guarded(byClient = true)).map {
                "$it: guard_erased_scope without its client_id"
            }
        val blind =
            plan.erased
                .filter {
                    it.ofClient == null && it.table in clients
                }.map { "${it.table}: has client_id, but no client rule" }
        return missing + gone + open + unguardedClients + blind + notCascading()
    }

    /** Seeds one row per table for [client] of [firm]; answers the rows of each table. */
    fun seed(
        firm: UUID,
        client: UUID,
        tables: Collection<String> = covered,
        known: Map<String, SeededRow> = emptyMap(),
    ): Map<String, SeededRow> = inFirm(firm) { schema.seed(tables, firm, client, known) }

    /** The tables that still hold the seeded [rows]. */
    fun present(
        firm: UUID,
        rows: Map<String, SeededRow>,
    ): Set<String> = inFirm(firm) { rows.filter { (table, row) -> exists(table, row) }.keys }

    /** The firm-owned tables into which a row of the scope can still be written; must be empty after a deletion. */
    fun writable(
        firm: UUID,
        client: UUID,
        rows: Map<String, SeededRow>,
        tables: Collection<String>,
    ): List<String> = tables.filterNot { refuses(it, firm, client, rows) }

    /** The tables of the plan that a client group's deletion empties. */
    val ofClient: Set<String> =
        plan.erased.filter { it.ofClient != null }.map { it.table }.toSet().let { direct ->
            var all = direct
            repeat(MAX_DEPTH) {
                all = all +
                    plan.rules
                        .filterIsInstance<GoesWith>()
                        .filter { it.parent in all }
                        .map { it.table }
            }
            all
        }

    /** The tables whose rows outlive a deleted firm for a while. */
    val outlivesFirm: Set<String> =
        plan.erased
            .filter { it.ofFirm == null }
            .map { it.table }
            .toSet()

    /** The tables a trigger guards. */
    val guardedTables: Set<String> get() = guarded()

    /** The tables a trigger with `client_id` guards. */
    val guardedByClient: Set<String> get() = guarded(byClient = true)

    private fun exists(
        table: String,
        row: SeededRow,
    ): Boolean {
        val key = keyOf(table)
        val where = key.joinToString(" and ") { "$it::text = '${row.getValue(it)}'" }
        return jdbc.sql("select exists (select 1 from $table where $where)").query(Boolean::class.java).single()
    }

    /** Writes the seeded row again, as it was, the way a late event would. */
    private fun refuses(
        table: String,
        firm: UUID,
        client: UUID,
        rows: Map<String, SeededRow>,
    ): Boolean {
        val columns = schema.tables.getValue(table)
        val row = rows.getValue(table)
        check(row["firm_id"] == firm.toString()) { "$table was not seeded for $client" }
        val values = columns.map { row[it.name]?.let { value -> "'${value.replace("'", "''")}'" } ?: "null" }
        val sql = "insert into $table (${columns.joinToString { it.name }}) overriding system value values (${values.joinToString()})"
        return try {
            inFirm(firm) { jdbc.sql(sql).update() }
            false
        } catch (e: DataAccessException) {
            // any other refusal (a duplicate key) says that the row is still there
            ErasedScope.causes(e)
        }
    }

    private fun keyOf(table: String): List<String> =
        jdbc
            .sql(
                """
                select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                 where i.indrelid = ?::regclass and i.indisprimary
                """.trimIndent(),
            ).param(table)
            .query(String::class.java)
            .list()
            .ifEmpty { error("$table has no primary key") }

    private fun guarded(byClient: Boolean = false): Set<String> =
        jdbc
            .sql(
                """
                select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid
                 where t.tgname = 'refuse_erased_scope' and c.relnamespace = current_schema()::regnamespace
                   and (not ? or encode(t.tgargs, 'escape') like 'client_id%')
                """.trimIndent(),
            ).param(byClient)
            .query(String::class.java)
            .list()
            .toSet()

    /** A table that is said to go with its parent must really be bound to it by a cascade. */
    private fun notCascading(): List<String> {
        val cascades =
            jdbc
                .sql(
                    "select conrelid::regclass::text || '>' || confrelid::regclass::text from pg_constraint " +
                        "where contype = 'f' and confdeltype = 'c' and connamespace = current_schema()::regnamespace",
                ).query(String::class.java)
                .list()
                .map { pair -> pair.split('>').joinToString(">") { it.replace("\"", "").substringAfterLast('.') } }
                .toSet()
        return plan.rules
            .filterIsInstance<GoesWith>()
            .filterNot { "${it.table}>${it.parent}" in cascades }
            .map { "${it.table}: no on delete cascade to ${it.parent}" }
    }

    private fun <T : Any> inFirm(
        firm: UUID,
        work: () -> T,
    ): T =
        checkNotNull(
            tx.execute {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .param(firm.toString())
                    .query(String::class.java)
                    .single()
                work()
            },
        )

    private companion object {
        const val MAX_DEPTH = 5
    }
}
