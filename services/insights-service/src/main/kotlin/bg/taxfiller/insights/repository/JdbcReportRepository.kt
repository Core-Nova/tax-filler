package bg.taxfiller.insights.repository

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.AmlLine
import bg.taxfiller.insights.model.DeadlineOutcomeLine
import bg.taxfiller.insights.model.DeadlineRow
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.PlannedJob
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.RevenueLine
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
                select f.client_id, f.currency, f.total,
                       case when f.due_date is not null then cast(:to as date) - f.due_date else coalesce(f.days_overdue, 0) end as days
                from invoice_fact f
                where f.firm_id = :firm and f.status in (:open) and f.total is not null and f.currency is not null
                    and $VISIBLE and $CLIENT
                order by f.client_id, f.invoice_id
                """.trimIndent(),
            ).params(common(query))
            .param("open", OPEN_INVOICES)
            .query { rs, _ ->
                OpenInvoice(uuid(rs, "client_id")!!, rs.getInt("days"), Money(rs.getBigDecimal("total"), currency(rs)))
            }.list()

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
                    where d.firm_id = :firm) f
                where (f.job_status is null or f.job_status not in (:done)) and $condition and $VISIBLE and $CLIENT
                    and (cast(:member as text) is null or f.preparer_id = cast(:member as text))
                order by f.due, f.deadline_id
                """.trimIndent(),
            ).params(common(query) + extra)
            .param("done", FactCodes.JOB_DONE.toList())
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

    override fun revenue(query: ReportQuery): List<RevenueLine> =
        jdbc
            .sql(
                """
                select f.currency,
                    count(*) filter (where f.issued_on between :from and :to and f.status <> :credited) as issued_count,
                    coalesce(sum(f.total) filter (where f.issued_on between :from and :to and f.status <> :credited), 0) as issued,
                    count(*) filter (where f.paid_on between :from and :to) as paid_count,
                    coalesce(sum(f.total) filter (where f.paid_on between :from and :to), 0) as paid,
                    coalesce(sum(f.total) filter (where f.issued_on between :from and :to and f.status in (:open)), 0) as unpaid
                from invoice_fact f
                where f.firm_id = :firm and f.total is not null and f.currency is not null and $VISIBLE and $CLIENT
                group by f.currency
                order by f.currency
                """.trimIndent(),
            ).params(common(query))
            .param("credited", FactCodes.INVOICE_CREDITED)
            .param("open", OPEN_INVOICES)
            .query { rs, _ ->
                val currency = currency(rs)
                RevenueLine(
                    rs.getInt("issued_count"),
                    Money(rs.getBigDecimal("issued"), currency),
                    rs.getInt("paid_count"),
                    Money(rs.getBigDecimal("paid"), currency),
                    Money(rs.getBigDecimal("unpaid"), currency),
                )
            }.list()
            .filter { it.invoicesIssued > 0 || it.invoicesPaid > 0 }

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
        )

    private fun uuid(
        rs: ResultSet,
        column: String,
    ): UUID? = rs.getObject(column, UUID::class.java)

    private fun currency(rs: ResultSet): Currency = Currency.valueOf(rs.getString("currency"))

    private fun hours(minutes: Long): BigDecimal = BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)

    private companion object {
        const val VISIBLE = Visibility.VISIBLE
        const val CLIENT = "(cast(:client as uuid) is null or f.client_id = cast(:client as uuid))"
        const val INVOICED = "invoiced"
        val OPEN_INVOICES = listOf(FactCodes.INVOICE_ISSUED, FactCodes.INVOICE_OVERDUE)
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
    }
}
