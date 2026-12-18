package bg.taxfiller.work.repository

import bg.taxfiller.work.model.ClientTimeValue
import bg.taxfiller.work.model.MemberRates
import bg.taxfiller.work.model.RateCards
import bg.taxfiller.work.model.RunningTimer
import bg.taxfiller.work.model.ServiceRates
import bg.taxfiller.work.model.TimeRounding
import bg.taxfiller.work.model.TimeRoundingMode
import bg.taxfiller.work.model.TimeValueRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Running timers (AF24), one per member. Callers bind the firm first. */
interface TimerStore {
    fun find(
        firmId: UUID,
        member: String,
        forUpdate: Boolean = false,
    ): RunningTimer?

    fun save(
        firmId: UUID,
        timer: RunningTimer,
        at: Instant,
    )

    fun remove(
        firmId: UUID,
        member: String,
    )
}

class JdbcTimerStore(
    private val jdbc: JdbcClient,
) : TimerStore {
    override fun find(
        firmId: UUID,
        member: String,
        forUpdate: Boolean,
    ): RunningTimer? =
        jdbc
            .sql(
                "select member_sub, job_id, task_id, client_id, billable, started_at, segment_started_at, accumulated_seconds " +
                    "from running_timer where firm_id = :firm and member_sub = :member" + if (forUpdate) " for update" else "",
            ).param("firm", firmId)
            .param("member", member)
            .query { rs, _ -> timerOf(rs) }
            .optional()
            .orElse(null)

    override fun save(
        firmId: UUID,
        timer: RunningTimer,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into running_timer (firm_id, member_sub, job_id, task_id, client_id, billable, started_at,
                                           segment_started_at, accumulated_seconds, updated_at)
                values (:firm, :member, :job, :task, :client, :billable, :started, :segment, :seconds, :at)
                on conflict (firm_id, member_sub) do update set
                    job_id = excluded.job_id, task_id = excluded.task_id, client_id = excluded.client_id,
                    billable = excluded.billable, started_at = excluded.started_at,
                    segment_started_at = excluded.segment_started_at, accumulated_seconds = excluded.accumulated_seconds,
                    updated_at = excluded.updated_at
                """.trimIndent(),
            ).param("firm", firmId)
            .param("member", timer.memberSub)
            .param("job", timer.jobId)
            .param("task", timer.taskId)
            .param("client", timer.clientId)
            .param("billable", timer.billable)
            .param("started", Timestamp.from(timer.startedAt))
            .param("segment", timer.segmentStartedAt?.let(Timestamp::from))
            .param("seconds", timer.accumulatedSeconds)
            .param("at", Timestamp.from(at))
            .update()
    }

    override fun remove(
        firmId: UUID,
        member: String,
    ) {
        jdbc
            .sql("delete from running_timer where firm_id = :firm and member_sub = :member")
            .param("firm", firmId)
            .param("member", member)
            .update()
    }

    private fun timerOf(rs: ResultSet) =
        RunningTimer(
            rs.getString("member_sub"),
            rs.getObject("job_id", UUID::class.java),
            rs.getObject("task_id", UUID::class.java),
            rs.getObject("client_id", UUID::class.java),
            rs.getBoolean("billable"),
            rs.getTimestamp("started_at").toInstant(),
            rs.getTimestamp("segment_started_at")?.toInstant(),
            rs.getLong("accumulated_seconds"),
        )
}

/** The firm's rounding rule and rates (AF24). Callers bind the firm first. */
interface RateStore {
    fun cards(firmId: UUID): RateCards

    fun saveRounding(
        firmId: UUID,
        rounding: TimeRounding,
        at: Instant,
        by: String,
    )

    /** Sets a member's rates; both null takes the row away. */
    fun saveMember(
        firmId: UUID,
        member: String,
        rates: MemberRates,
        at: Instant,
        by: String,
    )

    fun saveService(
        firmId: UUID,
        serviceKey: String,
        rates: ServiceRates,
        at: Instant,
        by: String,
    )
}

class JdbcRateStore(
    private val jdbc: JdbcClient,
) : RateStore {
    override fun cards(firmId: UUID): RateCards {
        val rounding =
            jdbc
                .sql("select rounding_minutes, rounding_mode from time_setting where firm_id = :firm")
                .param("firm", firmId)
                .query { rs, _ ->
                    TimeRounding(rs.getInt("rounding_minutes"), TimeRoundingMode.of(rs.getString("rounding_mode")) ?: TimeRoundingMode.UP)
                }.optional()
                .orElse(TimeRounding())
        val rows =
            jdbc
                .sql("select kind, subject, billable_rate, cost_rate, billable from rate_card where firm_id = :firm order by subject")
                .param("firm", firmId)
                .query { rs, _ ->
                    Triple(
                        rs.getString("kind") to rs.getString("subject"),
                        rs.getBigDecimal("billable_rate") to rs.getBigDecimal("cost_rate"),
                        rs.getObject("billable") as Boolean?,
                    )
                }.list()
        val members =
            rows.filter { it.first.first == MEMBER }.associate {
                it.first.second to
                    MemberRates(
                        it.second.first,
                        it.second.second,
                    )
            }
        val services = rows.filter { it.first.first == SERVICE }.associate { it.first.second to ServiceRates(it.second.first, it.third) }
        return RateCards(rounding, members, services)
    }

    override fun saveRounding(
        firmId: UUID,
        rounding: TimeRounding,
        at: Instant,
        by: String,
    ) {
        jdbc
            .sql(
                """
                insert into time_setting (firm_id, rounding_minutes, rounding_mode, updated_at, updated_by)
                values (:firm, :minutes, :mode, :at, :by)
                on conflict (firm_id) do update set rounding_minutes = excluded.rounding_minutes,
                    rounding_mode = excluded.rounding_mode, updated_at = excluded.updated_at, updated_by = excluded.updated_by
                """.trimIndent(),
            ).param("firm", firmId)
            .param("minutes", rounding.minutes)
            .param("mode", rounding.mode.key)
            .param("at", Timestamp.from(at))
            .param("by", by)
            .update()
    }

    override fun saveMember(
        firmId: UUID,
        member: String,
        rates: MemberRates,
        at: Instant,
        by: String,
    ) = upsert(firmId, MEMBER, member, rates.billableRate, rates.costRate, null, at, by)

    override fun saveService(
        firmId: UUID,
        serviceKey: String,
        rates: ServiceRates,
        at: Instant,
        by: String,
    ) = upsert(firmId, SERVICE, serviceKey, rates.billableRate, null, rates.billable, at, by)

    @Suppress("LongParameterList")
    private fun upsert(
        firmId: UUID,
        kind: String,
        subject: String,
        billableRate: BigDecimal?,
        costRate: BigDecimal?,
        billable: Boolean?,
        at: Instant,
        by: String,
    ) {
        if (billableRate == null && costRate == null && billable == null) {
            jdbc
                .sql("delete from rate_card where firm_id = :firm and kind = :kind and subject = :subject")
                .param("firm", firmId)
                .param("kind", kind)
                .param("subject", subject)
                .update()
            return
        }
        jdbc
            .sql(
                """
                insert into rate_card (firm_id, kind, subject, billable_rate, cost_rate, billable, updated_at, updated_by)
                values (:firm, :kind, :subject, :rate, :cost, :billable, :at, :by)
                on conflict (firm_id, kind, subject) do update set billable_rate = excluded.billable_rate,
                    cost_rate = excluded.cost_rate, billable = excluded.billable, updated_at = excluded.updated_at,
                    updated_by = excluded.updated_by
                """.trimIndent(),
            ).param("firm", firmId)
            .param("kind", kind)
            .param("subject", subject)
            .param("rate", billableRate)
            .param("cost", costRate)
            .param("billable", billable)
            .param("at", Timestamp.from(at))
            .param("by", by)
            .update()
    }

    private companion object {
        const val MEMBER = "member"
        const val SERVICE = "service"
    }
}

/** Who may see client-restricted rows: the viewer's account id and whether they hold `client.restricted.read`. */
data class ValueViewer(
    val sub: String,
    val seeRestricted: Boolean,
)

/** The value of each time entry at the rates of its day (AF24), and its sums per client group. Callers bind the firm first. */
interface TimeValueStore {
    fun find(
        firmId: UUID,
        entryId: UUID,
    ): TimeValueRow?

    fun save(
        firmId: UUID,
        row: TimeValueRow,
        at: Instant,
    )

    fun remove(
        firmId: UUID,
        entryId: UUID,
    )

    /** The billable time of [jobId] priced at the rates of its entries, in [currency] only, rounded once to two places (AF36). */
    fun pricedOfJob(
        firmId: UUID,
        jobId: UUID,
        currency: String,
    ): BigDecimal

    /** The period's sums per client group and currency, the rows of client groups the [viewer] may not see left out. */
    fun summary(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
        viewer: ValueViewer,
    ): List<ClientTimeValue>
}

class JdbcTimeValueStore(
    private val jdbc: JdbcClient,
) : TimeValueStore {
    override fun find(
        firmId: UUID,
        entryId: UUID,
    ): TimeValueRow? =
        jdbc
            .sql(
                "select entry_id, member_sub, client_id, job_id, work_date, minutes, billable, billable_rate, cost_rate, currency " +
                    "from time_value where firm_id = :firm and entry_id = :entry",
            ).param("firm", firmId)
            .param("entry", entryId)
            .query { rs, _ ->
                TimeValueRow(
                    rs.getObject("entry_id", UUID::class.java),
                    rs.getString("member_sub"),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getObject("job_id", UUID::class.java),
                    rs.getDate("work_date").toLocalDate(),
                    rs.getInt("minutes"),
                    rs.getBoolean("billable"),
                    rs.getBigDecimal("billable_rate"),
                    rs.getBigDecimal("cost_rate"),
                    rs.getString("currency").trim(),
                )
            }.optional()
            .orElse(null)

    override fun save(
        firmId: UUID,
        row: TimeValueRow,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into time_value (firm_id, entry_id, member_sub, client_id, job_id, work_date, minutes, billable,
                                        billable_rate, cost_rate, currency, updated_at)
                values (:firm, :entry, :member, :client, :job, :date, :minutes, :billable, :rate, :cost, :currency, :at)
                on conflict (firm_id, entry_id) do update set member_sub = excluded.member_sub, client_id = excluded.client_id,
                    job_id = excluded.job_id, work_date = excluded.work_date, minutes = excluded.minutes,
                    billable = excluded.billable, billable_rate = excluded.billable_rate, cost_rate = excluded.cost_rate,
                    currency = excluded.currency, updated_at = excluded.updated_at
                """.trimIndent(),
            ).param("firm", firmId)
            .param("entry", row.entryId)
            .param("member", row.memberSub)
            .param("client", row.clientId)
            .param("job", row.jobId)
            .param("date", java.sql.Date.valueOf(row.workDate))
            .param("minutes", row.minutes)
            .param("billable", row.billable)
            .param("rate", row.billableRate)
            .param("cost", row.costRate)
            .param("currency", row.currency)
            .param("at", Timestamp.from(at))
            .update()
    }

    override fun remove(
        firmId: UUID,
        entryId: UUID,
    ) {
        jdbc
            .sql("delete from time_value where firm_id = :firm and entry_id = :entry")
            .param("firm", firmId)
            .param("entry", entryId)
            .update()
    }

    override fun pricedOfJob(
        firmId: UUID,
        jobId: UUID,
        currency: String,
    ): BigDecimal =
        jdbc
            .sql(
                "select round(coalesce(sum(minutes * billable_rate / 60), 0), 2) from time_value " +
                    "where firm_id = :firm and job_id = :job and billable and billable_rate is not null and currency = :currency",
            ).param("firm", firmId)
            .param("job", jobId)
            .param("currency", currency)
            .query(BigDecimal::class.java)
            .single()

    override fun summary(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
        viewer: ValueViewer,
    ): List<ClientTimeValue> =
        jdbc
            .sql(SUMMARY)
            .param("firm", firmId)
            .param("from", java.sql.Date.valueOf(from))
            .param("to", java.sql.Date.valueOf(to))
            .param("viewer", viewer.sub)
            .param("see", viewer.seeRestricted)
            .query { rs, _ ->
                ClientTimeValue(
                    rs.getObject("client_id", UUID::class.java),
                    rs.getString("currency").trim(),
                    rs.getLong("billable_minutes"),
                    rs.getLong("billed_minutes"),
                    rs.getLong("unrated_minutes"),
                    rs.getBigDecimal("billable_value"),
                    rs.getBigDecimal("billed_value"),
                    rs.getBigDecimal("billable_value").subtract(rs.getBigDecimal("billed_value")),
                    rs.getBigDecimal("cost"),
                    rs.getLong("costed_minutes"),
                )
            }.list()

    private companion object {
        /**
         * Value is minutes over 60 times the rate, summed per client group and currency and rounded once. Billed is the
         * billable value of entries on a job that is invoiced; the rest of the billable value is work in progress.
         */
        val SUMMARY =
            """
            select v.client_id, v.currency,
                   coalesce(sum(v.minutes) filter (where v.billable), 0) as billable_minutes,
                   coalesce(sum(v.minutes) filter (where v.billable and j.status = 'invoiced'), 0) as billed_minutes,
                   coalesce(sum(v.minutes) filter (where v.billable and v.billable_rate is null), 0) as unrated_minutes,
                   round(coalesce(sum(v.minutes * v.billable_rate / 60) filter (where v.billable), 0), 2) as billable_value,
                   round(coalesce(sum(v.minutes * v.billable_rate / 60) filter (where v.billable and j.status = 'invoiced'), 0), 2)
                       as billed_value,
                   round(coalesce(sum(v.minutes * v.cost_rate / 60), 0), 2) as cost,
                   coalesce(sum(v.minutes) filter (where v.cost_rate is not null), 0) as costed_minutes
              from time_value v
              left join job j on j.firm_id = v.firm_id and j.id = v.job_id
             where v.firm_id = :firm and v.work_date between :from and :to
               and (cast(:see as boolean) or v.client_id is null or not exists (
                    select 1 from client_access ca where ca.firm_id = v.firm_id and ca.client_id = v.client_id
                       and ca.restricted and not (cast(:viewer as text) = any(ca.members))))
             group by v.client_id, v.currency
             order by v.client_id nulls last, v.currency
            """.trimIndent()
    }
}
