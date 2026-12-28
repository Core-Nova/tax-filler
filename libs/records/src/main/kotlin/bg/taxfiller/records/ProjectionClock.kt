package bg.taxfiller.records

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * When the newest event applied to a projected record happened (`projection_time`, [RecordsSchema]). Events arrive out
 * of order: a failed one is retried for hours (libs/messaging `DurableConsumer`), after newer ones were applied. A
 * projection asks [advance] first and writes only when it says so, in the same transaction; the row stays when the
 * projected one is deleted, so a late event cannot bring that back either. The firm is bound by the caller.
 */
class ProjectionClock(
    private val jdbc: JdbcClient,
) {
    /**
     * True when nothing newer than [at] was applied to [key] of [kind]; [at] is then its newest time. The same event
     * again is true too: applying it twice changes nothing.
     */
    fun advance(
        firmId: UUID,
        kind: String,
        key: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into projection_time (firm_id, kind, key, at) values (?, ?, ?, ?)
                on conflict (firm_id, kind, key) do update set at = excluded.at where projection_time.at <= excluded.at
                """.trimIndent(),
            ).params(firmId, kind, key, Timestamp.from(at))
            .update() == 1

    /** Whether something newer than [at] was applied to [key] of [kind]. */
    fun passed(
        firmId: UUID,
        kind: String,
        key: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 from projection_time where firm_id = ? and kind = ? and key = ? and at > ?)")
            .params(firmId, kind, key, Timestamp.from(at))
            .query(Boolean::class.java)
            .single()
}
