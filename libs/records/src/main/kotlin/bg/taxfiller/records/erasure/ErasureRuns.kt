package bg.taxfiller.records.erasure

import bg.taxfiller.messaging.KeptRecords
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** One deletion as this service has it (`scope_erasure`). */
data class ErasureRun(
    val scope: ErasureScope,
    val recordedAt: Instant,
    val attempts: Int,
    val deleted: Map<String, Long>,
    val kept: List<KeptRecords>,
    val completedAt: Instant?,
)

/** Rows of `scope_erasure` ([ErasureSchema]) and the deletes of a plan. The caller holds the transaction. */
class ErasureRuns(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    /** Waits for the transactions that write for this firm now; until this one ends, no other one writes for it. */
    fun lockFirm(firmId: UUID) {
        jdbc
            .sql("select 1 from (select pg_advisory_xact_lock(hashtextextended('erasure:' || ?, 0))) l")
            .param(firmId.toString())
            .query(Int::class.java)
            .single()
    }

    fun find(requestId: UUID): ErasureRun? =
        jdbc
            .sql("select * from scope_erasure where request_id = ?")
            .param(requestId)
            .query { rs, _ -> map(rs) }
            .optional()
            .orElse(null)

    /** Sets the mark: from now on nothing of the scope can be written. */
    fun record(
        scope: ErasureScope,
        at: Instant,
    ) {
        jdbc
            .sql("insert into scope_erasure (request_id, firm_id, client_id, recorded_at, next_attempt_at) values (?, ?, ?, ?, ?)")
            .params(scope.requestId, scope.firmId, scope.clientId, Timestamp.from(at), Timestamp.from(at))
            .update()
    }

    /** The next deletion that is due, taken until [leaseUntil] so that a second replica leaves it alone. */
    fun claimDue(
        now: Instant,
        leaseUntil: Instant,
    ): ErasureRun? =
        jdbc
            .sql(
                """
                update scope_erasure set next_attempt_at = ?, attempts = attempts + 1
                 where request_id = (select request_id from scope_erasure where completed_at is null and next_attempt_at <= ?
                                      order by recorded_at, request_id limit 1 for update skip locked)
                returning *
                """.trimIndent(),
            ).params(Timestamp.from(leaseUntil), Timestamp.from(now))
            .query { rs, _ -> map(rs) }
            .optional()
            .orElse(null)

    /** Lets the triggers of this transaction pass (`app.erasure`), which only a deletion may do. */
    fun allowErasure() {
        jdbc.sql("select set_config('app.erasure', 'on', true)").query(String::class.java).single()
    }

    /** Deletes at most [limit] rows of [rule] that belong to the scope of [run]; answers how many. */
    fun deleteBatch(
        run: ErasureRun,
        rule: Erased,
        limit: Int,
    ): Int {
        val condition = conditionOf(run, rule) ?: return 0
        val order = rule.orderBy?.let { "order by $it" }.orEmpty()
        val batch = "select ctid from ${rule.table} where $condition $order limit $limit"
        return statement("delete from ${rule.table} where ctid = any (array($batch))", run).update()
    }

    fun remaining(
        run: ErasureRun,
        rule: Erased,
    ): Long {
        val condition = conditionOf(run, rule) ?: return 0
        return statement("select count(*) from ${rule.table} where $condition", run).query(Long::class.java).single()
    }

    fun rewrite(
        run: ErasureRun,
        rule: Rewritten,
    ): Int {
        val condition = (if (run.scope.clientId == null) rule.ofFirm else rule.ofClient) ?: return 0
        return statement("update ${rule.table} set ${rule.set} where $condition", run).update()
    }

    /** Adds [rows] of [table] to the counts, in the transaction that deleted them, and keeps the claim until [leaseUntil]. */
    fun count(
        run: ErasureRun,
        table: String,
        rows: Int,
        leaseUntil: Instant,
    ) {
        jdbc
            .sql(
                """
                update scope_erasure set next_attempt_at = ?,
                       deleted = jsonb_set(deleted, array[?], to_jsonb(coalesce((deleted ->> ?)::bigint, 0) + ?))
                 where request_id = ?
                """.trimIndent(),
            ).params(Timestamp.from(leaseUntil), table, table, rows, run.scope.requestId)
            .update()
    }

    /** Lets go of the claim, so that the next pass goes on at [at]; [error] is the name of what went wrong, never its text. */
    fun postpone(
        requestId: UUID,
        at: Instant,
        error: String?,
    ) {
        jdbc
            .sql("update scope_erasure set next_attempt_at = ?, last_error = ? where request_id = ?")
            .params(Timestamp.from(at), error, requestId)
            .update()
    }

    /** Nothing is left but [kept]; that is counted again at [recountAt]. */
    fun complete(
        requestId: UUID,
        kept: List<KeptRecords>,
        at: Instant,
        recountAt: Instant,
    ) {
        jdbc
            .sql("update scope_erasure set completed_at = ?, kept = ?::jsonb, last_error = null, next_attempt_at = ? where request_id = ?")
            .params(Timestamp.from(at), json.writeValueAsString(kept), Timestamp.from(recountAt), requestId)
            .update()
    }

    /** The next finished deletion that kept something and is due to be counted again; the next count is at [recountAt]. */
    fun claimKept(
        now: Instant,
        recountAt: Instant,
    ): ErasureRun? =
        jdbc
            .sql(
                """
                update scope_erasure set next_attempt_at = ?
                 where request_id = (select request_id from scope_erasure
                                      where completed_at is not null and kept <> '[]'::jsonb and next_attempt_at <= ?
                                      order by next_attempt_at, request_id limit 1 for update skip locked)
                returning *
                """.trimIndent(),
            ).params(Timestamp.from(recountAt), Timestamp.from(now))
            .query { rs, _ -> map(rs) }
            .optional()
            .orElse(null)

    fun keep(
        requestId: UUID,
        kept: List<KeptRecords>,
    ) {
        jdbc
            .sql("update scope_erasure set kept = ?::jsonb where request_id = ?")
            .params(json.writeValueAsString(kept), requestId)
            .update()
    }

    private fun conditionOf(
        run: ErasureRun,
        rule: Erased,
    ): String? = if (run.scope.clientId == null) rule.ofFirm else rule.ofClient

    private fun statement(
        sql: String,
        run: ErasureRun,
    ): JdbcClient.StatementSpec {
        val named = mutableMapOf<String, Any>("firm" to run.scope.firmId)
        run.scope.clientId?.let { named["client"] = it }
        if (":before" in sql) named["before"] = Timestamp.from(run.recordedAt)
        return jdbc.sql(sql).params(named)
    }

    private fun map(rs: ResultSet) =
        ErasureRun(
            ErasureScope(
                rs.getObject("request_id", UUID::class.java),
                rs.getObject("firm_id", UUID::class.java),
                rs.getObject("client_id", UUID::class.java),
            ),
            rs.getTimestamp("recorded_at").toInstant(),
            rs.getInt("attempts"),
            json.readValue(rs.getString("deleted")),
            json.readValue(rs.getString("kept")),
            rs.getTimestamp("completed_at")?.toInstant(),
        )
}
