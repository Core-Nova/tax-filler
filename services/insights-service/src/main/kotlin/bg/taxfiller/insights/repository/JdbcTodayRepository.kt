package bg.taxfiller.insights.repository

import bg.taxfiller.insights.entity.InvoiceCountsRow
import bg.taxfiller.insights.entity.ItemCountsRow
import bg.taxfiller.insights.entity.JobCountsRow
import bg.taxfiller.insights.entity.MeetingRow
import bg.taxfiller.insights.entity.TodayCountsRow
import bg.taxfiller.insights.entity.WeekRow
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.TodayQuery
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.util.UUID

/**
 * [TodayRepository] in PostgreSQL. Every count leaves out what the caller may not see, exactly as the source services
 * do: a restricted client's rows count only for members assigned to it, or for a role holding `client.restricted.read`.
 */
class JdbcTodayRepository(
    private val jdbc: JdbcClient,
) : TodayRepository {
    override fun counts(query: TodayQuery): TodayCountsRow =
        TodayCountsRow(
            jobs = jobs(query),
            items = items(query),
            timesheetsToApprove = if (query.sections.timesheets) timesheets(query) else 0,
            week = week(query),
            invoices = if (query.sections.invoices) invoices(query) else null,
            entryMinutes = entryMinutes(query),
            meetings = meetings(query),
            lastEventAt =
                jdbc
                    .sql("select last_event_at from projection_state where firm_id = :firm")
                    .param("firm", query.firmId)
                    .query(Timestamp::class.java)
                    .optional()
                    .map { it.toInstant() }
                    .orElse(null),
        )

    override fun isMember(
        firmId: UUID,
        memberId: String,
    ): Boolean =
        jdbc
            .sql(
                """
                select exists (select 1 from member_status where firm_id = :firm and member_sub = :member and active)
                    or exists (select 1 from job_fact where firm_id = :firm and (preparer_id = :member or reviewer_id = :member))
                """.trimIndent(),
            ).param("firm", firmId)
            .param("member", memberId)
            .query(Boolean::class.java)
            .single()

    private fun jobs(query: TodayQuery): JobCountsRow =
        jdbc
            .sql(
                """
                select
                    count(*) filter (where f.preparer_id = :member and f.status not in (:done)) as open,
                    count(*) filter (where f.preparer_id = :member and f.status not in (:done) and f.due = :today) as due_today,
                    count(*) filter (where f.preparer_id = :member and f.status not in (:done) and f.due < :today) as overdue,
                    count(*) filter (where f.reviewer_id = :member and f.status = :review) as review,
                    count(*) filter (where f.status not in (:ready) and f.due between :today and :atRiskUntil) as at_risk,
                    count(*) filter (where f.status not in (:done) and exists (
                        select 1 from deadline_fact d
                        where d.firm_id = f.firm_id and d.job_id = f.job_id and d.state = :missed)) as missed
                from job_fact f
                where f.firm_id = :firm and (f.preparer_id = :member or f.reviewer_id = :member) and $VISIBLE
                """.trimIndent(),
            ).params(common(query))
            .param("done", FactCodes.JOB_DONE.toList())
            .param("ready", FactCodes.JOB_READY.toList())
            .param("review", FactCodes.JOB_REVIEW)
            .param("missed", FactCodes.DEADLINE_MISSED)
            .param("atRiskUntil", query.window.atRiskUntil)
            .query { rs, _ ->
                JobCountsRow(
                    rs.getInt("open"),
                    rs.getInt("due_today"),
                    rs.getInt("overdue"),
                    rs.getInt("review"),
                    rs.getInt("at_risk"),
                    rs.getInt("missed"),
                )
            }.single()

    private fun items(query: TodayQuery): ItemCountsRow =
        jdbc
            .sql(
                """
                select
                    count(*) filter (where f.kind = :approval and f.member_id = :member and f.state = :requested) as approvals,
                    count(*) filter (where f.kind = :aml and f.state in (:amlDue)) as aml_due,
                    count(*) filter (where f.kind in (:expiringKinds) and f.due between :today and :expiringUntil) as expiring,
                    count(*) filter (where f.kind = :triage and f.member_id = :member and f.state = :triageAssigned) as triage
                from today_item f
                where f.firm_id = :firm and $VISIBLE
                """.trimIndent(),
            ).params(common(query))
            .param("approval", FactCodes.KIND_APPROVAL)
            .param("requested", FactCodes.APPROVAL_REQUESTED)
            .param("aml", FactCodes.KIND_AML)
            .param("amlDue", AML_DUE)
            .param("expiringKinds", listOf(FactCodes.KIND_POA, FactCodes.KIND_KEP))
            .param("expiringUntil", query.window.expiringUntil)
            .param("triage", FactCodes.KIND_TRIAGE)
            .param("triageAssigned", FactCodes.TRIAGE_ASSIGNED)
            .query { rs, _ ->
                ItemCountsRow(
                    rs.getInt("approvals"),
                    if (query.sections.aml) rs.getInt("aml_due") else 0,
                    rs.getInt("expiring"),
                    if (query.sections.triage) rs.getInt("triage") else 0,
                )
            }.single()

    /**
     * The member's meetings that start today (not cancelled or deleted), for clients the caller may see; one with no
     * client only to its host.
     */
    private fun meetings(query: TodayQuery): List<MeetingRow> =
        jdbc
            .sql(
                """
                select f.meeting_id, f.client_id, f.starts_at, f.ends_at, f.status from meeting_fact f
                where f.firm_id = :firm and f.host_id = :member and not f.deleted and f.status <> :cancelled
                    and f.starts_at >= :dayStart and f.starts_at < :dayEnd and $VISIBLE
                    and (f.client_id is not null or f.host_id = :viewer)
                order by f.starts_at, f.meeting_id
                """.trimIndent(),
            ).params(common(query))
            .param("cancelled", FactCodes.MEETING_CANCELLED)
            .param("dayStart", Timestamp.from(query.window.dayStart))
            .param("dayEnd", Timestamp.from(query.window.dayEnd))
            .query { rs, _ ->
                MeetingRow(
                    rs.getObject("meeting_id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getTimestamp("starts_at").toInstant(),
                    rs.getTimestamp("ends_at")?.toInstant(),
                    rs.getString("status"),
                )
            }.list()

    private fun timesheets(query: TodayQuery): Int =
        jdbc
            .sql("select count(*) from time_fact where firm_id = :firm and state = :submitted and member_id <> :member")
            .param("firm", query.firmId)
            .param("submitted", FactCodes.WEEK_SUBMITTED)
            .param("member", query.memberId)
            .query(Int::class.java)
            .single()

    private fun week(query: TodayQuery): WeekRow? =
        jdbc
            .sql("select state, minutes from time_fact where firm_id = :firm and member_id = :member and week = :week")
            .param("firm", query.firmId)
            .param("member", query.memberId)
            .param("week", query.window.week)
            .query { rs, _ -> WeekRow(rs.getString("state"), rs.getObject("minutes") as? Int) }
            .optional()
            .orElse(null)

    /** The member's own time this week from the time entries (their own: no access filter, as in their timesheet). */
    private fun entryMinutes(query: TodayQuery): Long? =
        jdbc
            .sql(
                """
                select case when count(*) = 0 then null else coalesce(sum(minutes) filter (where not deleted), 0) end
                from time_entry_fact where firm_id = :firm and member_id = :member and day between :from and :until
                """.trimIndent(),
            ).param("firm", query.firmId)
            .param("member", query.memberId)
            .param("from", query.window.weekStart)
            .param("until", query.window.weekStart.plusDays(DAYS_IN_WEEK - 1))
            .query(Long::class.javaObjectType)
            .optional()
            .orElse(null)

    private fun invoices(query: TodayQuery): InvoiceCountsRow =
        jdbc
            .sql(
                """
                select count(*) filter (where f.status in (:unpaid)) as unpaid, count(*) filter (where f.status = :overdue) as overdue
                from invoice_fact f
                where f.firm_id = :firm and $VISIBLE
                """.trimIndent(),
            ).params(common(query))
            .param("unpaid", listOf(FactCodes.INVOICE_ISSUED, FactCodes.INVOICE_PARTLY_PAID, FactCodes.INVOICE_OVERDUE))
            .param("overdue", FactCodes.INVOICE_OVERDUE)
            .query { rs, _ -> InvoiceCountsRow(rs.getInt("unpaid"), rs.getInt("overdue")) }
            .single()

    private fun common(query: TodayQuery): Map<String, Any> =
        mapOf(
            "firm" to query.firmId,
            "member" to query.memberId,
            "viewer" to query.viewer,
            "seeRestricted" to query.seeRestricted,
            "today" to query.window.today,
        )

    private companion object {
        const val DAYS_IN_WEEK = 7L
        val AML_DUE = listOf(FactCodes.AML_SUBMITTED, FactCodes.AML_HIGH_RISK, FactCodes.AML_REREVIEW_DUE)

        const val VISIBLE = Visibility.VISIBLE
    }
}
