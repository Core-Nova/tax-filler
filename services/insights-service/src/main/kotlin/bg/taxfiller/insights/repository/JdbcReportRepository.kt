package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.AmlLine
import bg.taxfiller.insights.model.CapacityHours
import bg.taxfiller.insights.model.DeadlineOutcomeLine
import bg.taxfiller.insights.model.DeadlineRow
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.HoursBilledLine
import bg.taxfiller.insights.model.JobDueLine
import bg.taxfiller.insights.model.MeetingLine
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.OpenRequestGroup
import bg.taxfiller.insights.model.PlannedJob
import bg.taxfiller.insights.model.ReplySeconds
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.ResponseSeconds
import bg.taxfiller.insights.model.RevenueInvoice
import bg.taxfiller.insights.model.SatisfactionSums
import bg.taxfiller.insights.model.WipLine
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.math.RoundingMode
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** [ReportRepository] in PostgreSQL: one query per report part, every one filtered by access, client and member. */
class JdbcReportRepository(
    private val jdbc: JdbcClient,
) : ReportRepository {
    override fun wip(query: ReportQuery): List<WipLine> =
        jdbc
            .sql(
                """
                with jobs as (
                    select f.client_id, count(*) as open_jobs from job_fact f
                    where f.firm_id = :firm and f.client_id is not null and f.status not in (:done) and $VISIBLE and $CLIENT
                        and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                    group by f.client_id),
                time as (
                    select f.client_id, sum(f.minutes) as minutes from time_entry_fact f
                    left join job_fact j on j.firm_id = f.firm_id and j.job_id = f.job_id
                    where f.firm_id = :firm and f.client_id is not null and not f.deleted and f.billable
                        and f.day between :from and :to and coalesce(j.status, '') <> :invoiced and $VISIBLE and $CLIENT
                        and (cast(:member as text) is null or f.member_id = cast(:member as text))
                    group by f.client_id)
                select coalesce(j.client_id, t.client_id) as client_id, coalesce(j.open_jobs, 0) as open_jobs,
                       coalesce(t.minutes, 0) as minutes
                from jobs j full join time t on t.client_id = j.client_id
                order by 1
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.JOB_DONE.toList())
            .param("invoiced", INVOICED)
            .query { rs, _ -> WipLine(uuid(rs, "client_id")!!, rs.getInt("open_jobs"), hours(rs.getLong("minutes"))) }
            .list()

    override fun openJobs(query: ReportQuery): List<PlannedJob> =
        jdbc
            .sql(
                """
                select f.job_id, f.preparer_id, f.client_id, f.status, f.due, f.budget_hours,
                       (select coalesce(sum(t.minutes), 0) from time_entry_fact t
                        where t.firm_id = f.firm_id and t.job_id = f.job_id and not t.deleted) as spent_minutes
                from job_fact f
                where f.firm_id = :firm and f.preparer_id is not null and f.status not in (:done) and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                order by f.due nulls last, f.job_id
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.JOB_DONE.toList())
            .query { rs, _ ->
                PlannedJob(
                    uuid(rs, "job_id")!!,
                    rs.getString("preparer_id"),
                    uuid(rs, "client_id"),
                    rs.getString("status"),
                    rs.getObject("due", LocalDate::class.java),
                    rs.getBigDecimal("budget_hours"),
                    hours(rs.getLong("spent_minutes")),
                )
            }.list()

    override fun capacityHours(firmId: UUID): CapacityHours {
        val rows =
            jdbc
                .sql("select member_sub, weekly_hours from capacity_fact where firm_id = :firm and weekly_hours is not null")
                .param("firm", firmId)
                .query { rs, _ -> rs.getString("member_sub") to rs.getBigDecimal("weekly_hours") }
                .list()
        return CapacityHours(rows.firstOrNull { it.first.isEmpty() }?.second, rows.filter { it.first.isNotEmpty() }.toMap())
    }

    override fun activeMembers(firmId: UUID): List<String> =
        jdbc
            .sql("select member_sub from member_status where firm_id = :firm and active order by member_sub")
            .param("firm", firmId)
            .query(String::class.java)
            .list()

    override fun absences(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<MemberAbsence> =
        jdbc
            .sql(
                """
                select d.account_sub, a.from_date, a.to_date, a.absence_id from absence_fact a
                join member_directory d on d.firm_id = a.firm_id and d.membership_id = a.membership_id
                where a.firm_id = :firm and a.from_date <= :to and a.to_date >= :from
                order by a.from_date, a.absence_id
                """.trimIndent(),
            ).param("firm", firmId)
            .param("from", from)
            .param("to", to)
            .query { rs, _ ->
                MemberAbsence(
                    rs.getString("account_sub"),
                    rs.getObject("from_date", LocalDate::class.java),
                    rs.getObject("to_date", LocalDate::class.java),
                    uuid(rs, "absence_id")!!,
                )
            }.list()

    override fun meetings(
        query: ReportQuery,
        from: Instant,
        to: Instant,
    ): List<MeetingLine> =
        jdbc
            .sql(
                """
                select f.meeting_id, f.host_id, f.client_id, f.starts_at, f.ends_at, f.status from meeting_fact f
                where f.firm_id = :firm and not f.deleted and f.status <> :cancelled
                    and f.starts_at >= :startFrom and f.starts_at < :startTo and $VISIBLE and $CLIENT
                    and (f.client_id is not null or f.host_id = :viewer)
                    and (cast(:member as text) is null or f.host_id = cast(:member as text))
                order by f.starts_at, f.meeting_id
                """.trimIndent(),
            ).params(common(query))
            .param("cancelled", FactCodes.MEETING_CANCELLED)
            .param("startFrom", Timestamp.from(from))
            .param("startTo", Timestamp.from(to))
            .query { rs, _ ->
                MeetingLine(
                    uuid(rs, "meeting_id")!!,
                    rs.getString("host_id"),
                    uuid(rs, "client_id"),
                    rs.getTimestamp("starts_at").toInstant(),
                    rs.getTimestamp("ends_at")?.toInstant(),
                    rs.getString("status"),
                )
            }.list()

    override fun billableMinutes(query: ReportQuery): Map<String, Long> =
        jdbc
            .sql(
                """
                select f.member_id, sum(f.minutes) as minutes from time_entry_fact f
                where f.firm_id = :firm and not f.deleted and f.billable and f.day between :from and :to and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.member_id = cast(:member as text))
                group by f.member_id
                """.trimIndent(),
            ).params(common(query))
            .query { rs, _ -> rs.getString("member_id") to rs.getLong("minutes") }
            .list()
            .toMap()

    override fun openInvoices(query: ReportQuery): List<OpenInvoice> =
        jdbc
            .sql(
                """
                select f.invoice_id, f.client_id,
                       case when f.due_date is not null then cast(:to as date) - f.due_date else coalesce(f.days_overdue, 0) end as days
                from invoice_fact f
                where f.firm_id = :firm and f.status in (:open) and $VISIBLE and $CLIENT
                order by f.client_id, f.invoice_id
                """.trimIndent(),
            ).params(common(query))
            .param("open", OPEN_INVOICES)
            .query { rs, _ -> OpenInvoice(uuid(rs, "invoice_id")!!, uuid(rs, "client_id")!!, rs.getInt("days")) }
            .list()

    override fun deadlinesAtRisk(query: ReportQuery): List<DeadlineRow> =
        deadlines(query, "f.state in (:states)", mapOf("states" to listOf(FactCodes.DEADLINE_DUE_SOON, FactCodes.DEADLINE_MISSED)))

    override fun deadlinesDue(
        query: ReportQuery,
        from: LocalDate,
        to: LocalDate,
    ): List<DeadlineRow> = deadlines(query, "f.due between :dueFrom and :dueTo", mapOf("dueFrom" to from, "dueTo" to to))

    private fun deadlines(
        query: ReportQuery,
        condition: String,
        extra: Map<String, Any>,
    ): List<DeadlineRow> =
        jdbc
            .sql(
                """
                select * from (
                    select d.firm_id, d.deadline_id, d.job_id, coalesce(d.client_id, j.client_id) as client_id,
                           j.preparer_id, j.status as job_status, d.due, d.state
                    from deadline_fact d left join job_fact j on j.firm_id = d.firm_id and j.job_id = d.job_id
                    where d.firm_id = :firm and d.state <> :closed) f
                where (f.job_status is null or f.job_status not in (:done)) and $condition and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                order by f.due, f.deadline_id
                """.trimIndent(),
            ).params(common(query) + extra)
            .param("done", FactCodes.JOB_DONE.toList())
            .param("closed", FactCodes.DEADLINE_CLOSED)
            .query { rs, _ ->
                DeadlineRow(
                    uuid(rs, "deadline_id")!!,
                    uuid(rs, "job_id"),
                    uuid(rs, "client_id"),
                    rs.getString("preparer_id"),
                    rs.getObject("due", LocalDate::class.java),
                    rs.getString("state"),
                )
            }.list()

    override fun deadlineOutcomes(query: ReportQuery): List<DeadlineOutcomeLine> =
        jdbc
            .sql(
                """
                select f.preparer_id,
                    count(*) filter (where (f.filed_on is not null or f.status in (:done)) and (f.filed_on is null or f.filed_on <= f.due)) as met,
                    count(*) filter (where f.filed_on > f.due) as late,
                    count(*) filter (where f.filed_on is null and f.status not in (:done) and f.due < :today) as missed,
                    count(*) filter (where f.filed_on is null and f.status not in (:done) and f.due >= :today) as open
                from job_fact f
                where f.firm_id = :firm and f.due between :from and :to and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                group by f.preparer_id
                order by f.preparer_id nulls last
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.JOB_DONE.toList())
            .query { rs, _ ->
                DeadlineOutcomeLine(
                    rs.getString("preparer_id"),
                    rs.getInt("met"),
                    rs.getInt("late"),
                    rs.getInt("missed"),
                    rs.getInt("open"),
                )
            }.list()

    override fun revenueInvoices(query: ReportQuery): List<RevenueInvoice> =
        jdbc
            .sql(
                """
                select f.invoice_id, f.client_id, f.status, f.issued_on, f.paid_on
                from invoice_fact f
                where f.firm_id = :firm and (f.issued_on between :from and :to or f.paid_on between :from and :to)
                    and $VISIBLE and $CLIENT
                order by f.invoice_id
                """.trimIndent(),
            ).params(common(query))
            .query { rs, _ ->
                RevenueInvoice(
                    uuid(rs, "invoice_id")!!,
                    rs.getString("status"),
                    rs.getDate("issued_on")?.toLocalDate(),
                    rs.getDate("paid_on")?.toLocalDate(),
                    uuid(rs, "client_id"),
                )
            }.list()

    override fun hoursBilled(query: ReportQuery): List<HoursBilledLine> =
        jdbc
            .sql(
                """
                select f.client_id, sum(f.minutes) as logged,
                    coalesce(sum(f.minutes) filter (where f.billable), 0) as billable,
                    coalesce(sum(f.minutes) filter (where f.billable and j.status = :invoiced), 0) as billed
                from time_entry_fact f
                left join job_fact j on j.firm_id = f.firm_id and j.job_id = f.job_id
                where f.firm_id = :firm and not f.deleted and f.client_id is not null and f.day between :from and :to
                    and $VISIBLE and $CLIENT and (cast(:member as text) is null or f.member_id = cast(:member as text))
                group by f.client_id
                order by f.client_id
                """.trimIndent(),
            ).params(common(query))
            .param("invoiced", INVOICED)
            .query { rs, _ ->
                HoursBilledLine(
                    uuid(rs, "client_id")!!,
                    hours(rs.getLong("logged")),
                    hours(rs.getLong("billable")),
                    hours(rs.getLong("billed")),
                )
            }.list()

    override fun aml(query: ReportQuery): List<AmlLine> =
        jdbc
            .sql(
                """
                select f.state, count(*) as files from today_item f
                where f.firm_id = :firm and f.kind = :aml and $VISIBLE and $CLIENT
                group by f.state order by f.state
                """.trimIndent(),
            ).params(common(query))
            .param("aml", FactCodes.KIND_AML)
            .query { rs, _ -> AmlLine(rs.getString("state"), rs.getInt("files")) }
            .list()

    override fun jobsDue(
        query: ReportQuery,
        from: LocalDate?,
        to: LocalDate?,
    ): List<JobDueLine> =
        jdbc
            .sql(
                """
                select f.job_id, f.client_id, f.preparer_id, f.status, f.due, f.due - :today as days_left from job_fact f
                where f.firm_id = :firm and f.due is not null and f.status not in (:done) and $VISIBLE and $CLIENT
                    and (cast(:dueFrom as date) is null or f.due >= cast(:dueFrom as date))
                    and (cast(:dueTo as date) is null or f.due <= cast(:dueTo as date))
                    and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                order by f.due, f.job_id
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.JOB_DONE.toList())
            .param("dueFrom", from)
            .param("dueTo", to)
            .query { rs, _ ->
                JobDueLine(
                    uuid(rs, "job_id")!!,
                    uuid(rs, "client_id"),
                    rs.getString("preparer_id"),
                    rs.getString("status"),
                    rs.getObject("due", LocalDate::class.java),
                    rs.getInt("days_left"),
                )
            }.list()

    override fun openRequests(query: ReportQuery): List<OpenRequestGroup> =
        jdbc
            .sql(
                """
                select f.client_id, count(*) as open_requests, min(f.sent_at) as oldest from request_fact f
                where f.firm_id = :firm and f.sent_at is not null and (f.completed_at is null or f.sent_at > f.completed_at)
                    and $VISIBLE and $CLIENT
                group by f.client_id order by min(f.sent_at), f.client_id
                """.trimIndent(),
            ).params(common(query))
            .query { rs, _ ->
                OpenRequestGroup(uuid(rs, "client_id")!!, rs.getInt("open_requests"), rs.getTimestamp("oldest").toInstant())
            }.list()

    override fun responseTimes(query: ReportQuery): List<ResponseSeconds> =
        jdbc
            .sql(
                """
                with handled as (
                    select f.assignee_id, extract(epoch from (f.state_at - f.opened_at)) as seconds from triage_fact f
                    where f.firm_id = :firm and f.state = :done and f.opened_at is not null and f.assignee_id is not null
                        and cast(f.state_at at time zone cast(:zone as text) as date) between :from and :to and $VISIBLE
                        and (cast(:member as text) is null or f.assignee_id = cast(:member as text))),
                waiting as (
                    select f.assignee_id, count(*) as items from triage_fact f
                    where f.firm_id = :firm and f.state = :assigned and f.assignee_id is not null and $VISIBLE
                        and (cast(:member as text) is null or f.assignee_id = cast(:member as text))
                    group by f.assignee_id),
                times as (
                    select assignee_id, count(*) as handled, avg(seconds) as average,
                           percentile_cont(0.5) within group (order by seconds) as median
                    from handled group by assignee_id)
                select coalesce(t.assignee_id, w.assignee_id) as member, coalesce(t.handled, 0) as handled,
                       coalesce(t.average, 0) as average, coalesce(t.median, 0) as median, coalesce(w.items, 0) as waiting
                from times t full join waiting w on w.assignee_id = t.assignee_id
                order by 1
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.TRIAGE_DONE)
            .param("assigned", FactCodes.TRIAGE_ASSIGNED)
            .query { rs, _ ->
                ResponseSeconds(
                    rs.getString("member"),
                    rs.getInt("handled"),
                    rs.getDouble("average"),
                    rs.getDouble("median"),
                    rs.getInt("waiting"),
                )
            }.list()

    /**
     * AF26: each message gets the count of replies before it in its thread (`seg`); the replies of a thread with seg n
     * answer the client messages with seg n, from the first of them. Only replies with a client message before them count.
     */
    override fun replyTimes(
        query: ReportQuery,
        since: Instant,
    ): List<ReplySeconds> =
        jdbc
            .sql(
                """
                with msgs as (
                    select f.thread_id, f.direction, f.member_id, f.at,
                           count(*) filter (where f.direction = 'out') over (partition by f.thread_id order by f.at, f.message_id
                               rows between unbounded preceding and 1 preceding) as seg
                    from message_fact f
                    where f.firm_id = :firm and f.at >= :since and $VISIBLE),
                asks as (
                    select thread_id, seg, min(at) as asked_at from msgs where direction = 'in' group by thread_id, seg),
                replies as (
                    select r.member_id, cast(date_trunc('week', r.at at time zone cast(:zone as text)) as date) as week,
                           extract(epoch from (r.at - a.asked_at)) as seconds
                    from msgs r join asks a on a.thread_id = r.thread_id and a.seg = r.seg
                    where r.direction = 'out' and r.member_id is not null
                        and cast(r.at at time zone cast(:zone as text) as date) between :from and :to
                        and (cast(:member as text) is null or r.member_id = cast(:member as text)))
                select member_id, week, count(*) as replies,
                       percentile_cont(0.5) within group (order by seconds) as median,
                       percentile_cont(0.9) within group (order by seconds) as p90,
                       grouping(member_id, week) as whole
                from replies group by grouping sets ((member_id, week), ())
                order by whole, member_id, week
                """.trimIndent(),
            ).params(common(query))
            .param("since", Timestamp.from(since))
            .query { rs, _ ->
                ReplySeconds(
                    rs.getString("member_id"),
                    rs.getObject("week", LocalDate::class.java),
                    rs.getInt("replies"),
                    rs.getObject("median")?.let { (it as Number).toDouble() },
                    rs.getObject("p90")?.let { (it as Number).toDouble() },
                )
            }.list()

    override fun satisfaction(
        query: ReportQuery,
        byMember: Boolean,
    ): List<SatisfactionSums> {
        val group = if (byMember) "f.member_id" else "f.client_id"
        return jdbc
            .sql(
                """
                select $group as grp, count(*) as ratings, sum(f.score) as total,
                       count(*) filter (where f.score >= 4) as positive, count(*) filter (where f.score <= 2) as negative
                from feedback_fact f
                where f.firm_id = :firm and $group is not null
                    and cast(f.rated_at at time zone cast(:zone as text) as date) between :from and :to and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.member_id = cast(:member as text))
                group by $group order by $group
                """.trimIndent(),
            ).params(common(query))
            .query { rs, _ ->
                val key = rs.getString("grp")
                SatisfactionSums(
                    if (byMember) key else null,
                    if (byMember) null else UUID.fromString(key),
                    rs.getInt("ratings"),
                    rs.getInt("total"),
                    rs.getInt("positive"),
                    rs.getInt("negative"),
                )
            }.list()
    }

    override fun lastEventAt(firmId: UUID): Instant? =
        jdbc
            .sql("select last_event_at from projection_state where firm_id = :firm")
            .param("firm", firmId)
            .query(Timestamp::class.java)
            .optional()
            .map { it.toInstant() }
            .orElse(null)

    private fun common(query: ReportQuery): Map<String, Any?> =
        mapOf(
            "firm" to query.firmId,
            "viewer" to query.viewer,
            "seeRestricted" to query.seeRestricted,
            "from" to query.from,
            "to" to query.to,
            "today" to query.today,
            "client" to query.client,
            "member" to query.member,
            "zone" to query.zone.id,
        )

    private fun uuid(
        rs: ResultSet,
        column: String,
    ): UUID? = rs.getObject(column, UUID::class.java)

    private fun hours(minutes: Long): BigDecimal = BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)

    private companion object {
        const val VISIBLE = Visibility.VISIBLE
        const val CLIENT = "(cast(:client as uuid) is null or f.client_id = cast(:client as uuid))"
        const val INVOICED = "invoiced"
        val OPEN_INVOICES = listOf(FactCodes.INVOICE_ISSUED, FactCodes.INVOICE_PARTLY_PAID, FactCodes.INVOICE_OVERDUE)
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
    }
}
