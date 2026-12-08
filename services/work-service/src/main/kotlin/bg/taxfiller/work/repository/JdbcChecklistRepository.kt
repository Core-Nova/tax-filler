package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.ChecklistRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `job_checklist` over JDBC. */
class JdbcChecklistRepository(
    private val jdbc: JdbcClient,
) : ChecklistStore {
    override fun find(
        firmId: UUID,
        jobId: UUID,
    ): ChecklistRow? = one(firmId, jobId, "")

    override fun findForUpdate(
        firmId: UUID,
        jobId: UUID,
    ): ChecklistRow? = one(firmId, jobId, " for update")

    private fun one(
        firmId: UUID,
        jobId: UUID,
        suffix: String,
    ): ChecklistRow? =
        jdbc
            .sql(
                "select job_id, firm_id, version, items::text as items, updated_at from job_checklist where firm_id = ? and job_id = ?$suffix",
            ).params(firmId, jobId)
            .query(::row)
            .optional()
            .orElse(null)

    override fun save(row: ChecklistRow) {
        jdbc
            .sql(
                """
                insert into job_checklist (job_id, firm_id, version, items, updated_at) values (?, ?, ?, cast(? as jsonb), ?)
                on conflict (job_id) do update set version = excluded.version, items = excluded.items, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(row.jobId, row.firmId, row.version, row.items, Timestamp.from(row.updatedAt))
            .update()
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): ChecklistRow =
        ChecklistRow(
            jobId = rs.getObject("job_id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            version = rs.getInt("version"),
            items = rs.getString("items"),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )
}

/** `consumed_event` over JDBC: an insert that does nothing when the event was already handled. */
class JdbcConsumedEvents(
    private val jdbc: JdbcClient,
) : ConsumedEvents {
    override fun firstTime(
        firmId: UUID,
        eventId: UUID,
        subject: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into consumed_event (firm_id, event_id, subject, consumed_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, event_id) do nothing",
            ).params(firmId, eventId, subject, Timestamp.from(at))
            .update() == 1
}
