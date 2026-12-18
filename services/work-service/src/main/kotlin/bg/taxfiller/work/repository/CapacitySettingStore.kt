package bg.taxfiller.work.repository

import bg.taxfiller.work.model.CapacitySettings
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The firm's weekly capacity settings and the budget alerts already sent (AF36). Callers bind the firm first. */
interface CapacitySettingStore {
    fun settings(firmId: UUID): CapacitySettings

    /** Sets the hours of [member] (null: the firm's default). */
    fun save(
        firmId: UUID,
        member: String?,
        weeklyHours: BigDecimal,
        at: Instant,
        by: String,
    )

    /** Takes [member]'s own hours away (the default applies again). */
    fun remove(
        firmId: UUID,
        member: String,
    )
}

class JdbcCapacitySettingStore(
    private val jdbc: JdbcClient,
) : CapacitySettingStore {
    override fun settings(firmId: UUID): CapacitySettings {
        val rows =
            jdbc
                .sql("select member_sub, weekly_hours from capacity_setting where firm_id = :firm order by member_sub")
                .param("firm", firmId)
                .query { rs, _ -> rs.getString("member_sub") to rs.getBigDecimal("weekly_hours") }
                .list()
        return CapacitySettings(rows.firstOrNull { it.first.isEmpty() }?.second, rows.filter { it.first.isNotEmpty() }.toMap())
    }

    override fun save(
        firmId: UUID,
        member: String?,
        weeklyHours: BigDecimal,
        at: Instant,
        by: String,
    ) {
        jdbc
            .sql(
                """
                insert into capacity_setting (firm_id, member_sub, weekly_hours, updated_at, updated_by)
                values (:firm, :member, :hours, :at, :by)
                on conflict (firm_id, member_sub) do update set
                    weekly_hours = excluded.weekly_hours, updated_at = excluded.updated_at, updated_by = excluded.updated_by
                """.trimIndent(),
            ).param("firm", firmId)
            .param("member", member.orEmpty())
            .param("hours", weeklyHours)
            .param("at", Timestamp.from(at))
            .param("by", by)
            .update()
    }

    override fun remove(
        firmId: UUID,
        member: String,
    ) {
        jdbc
            .sql("delete from capacity_setting where firm_id = :firm and member_sub = :member")
            .param("firm", firmId)
            .param("member", member)
            .update()
    }
}

/** Budget alerts sent per job and percentage (AF36), so a threshold alerts once; [amount] true is the money budget's own list. */
interface BudgetAlertStore {
    /** Notes that the alert at [percent] went out for [jobId]; false when it had already. */
    fun markSent(
        firmId: UUID,
        jobId: UUID,
        percent: Int,
        at: Instant,
        amount: Boolean = false,
    ): Boolean
}

class JdbcBudgetAlertStore(
    private val jdbc: JdbcClient,
) : BudgetAlertStore {
    override fun markSent(
        firmId: UUID,
        jobId: UUID,
        percent: Int,
        at: Instant,
        amount: Boolean,
    ): Boolean =
        jdbc
            .sql(
                "insert into ${if (amount) "budget_value_alert" else "budget_alert"} (firm_id, job_id, percent, sent_at) " +
                    "values (:firm, :job, :percent, :at) on conflict do nothing",
            ).param("firm", firmId)
            .param("job", jobId)
            .param("percent", percent)
            .param("at", Timestamp.from(at))
            .update() == 1
}
