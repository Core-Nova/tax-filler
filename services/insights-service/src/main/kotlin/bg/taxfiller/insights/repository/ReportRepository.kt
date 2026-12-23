package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.AmlLine
import bg.taxfiller.insights.model.CapacityHours
import bg.taxfiller.insights.model.DeadlineOutcomeLine
import bg.taxfiller.insights.model.DeadlineRow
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
import bg.taxfiller.insights.model.SearchQuery
import bg.taxfiller.insights.model.SearchResult
import bg.taxfiller.insights.model.WipLine
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Reads the read models behind reports and the planner. Every query leaves out rows of clients the caller may not see
 * ([ReportQuery.seeRestricted], [ReportQuery.viewer]) and applies the client and member filters. Callers bind the firm
 * first (row-level security).
 */
interface ReportRepository {
    fun wip(query: ReportQuery): List<WipLine>

    /** Open jobs (not filed or invoiced) of the firm with their preparer, due date, budget and hours spent. */
    fun openJobs(query: ReportQuery): List<PlannedJob>

    /** The weekly hours the firm set (AF36): its default and the members' own. */
    fun capacityHours(firmId: UUID): CapacityHours

    /** The firm's active members (identity's events). */
    fun activeMembers(firmId: UUID): List<String>

    /** Absences that touch [from]..[to], by account id (members whose membership is unknown are left out). */
    fun absences(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<MemberAbsence>

    /** Billable minutes per member in the period. */
    fun billableMinutes(query: ReportQuery): Map<String, Long>

    /** Issued and overdue invoices (ids, clients, days overdue at the period's end; amounts come from billing-service). */
    fun openInvoices(query: ReportQuery): List<OpenInvoice>

    /** Deadlines due soon or missed whose job is still open. */
    fun deadlinesAtRisk(query: ReportQuery): List<DeadlineRow>

    /** Deadlines (of any state) falling from [from] to [to], whose job is still open: the planner's. */
    fun deadlinesDue(
        query: ReportQuery,
        from: LocalDate,
        to: LocalDate,
    ): List<DeadlineRow>

    /**
     * Meetings that start from [from] (included) to [to] (excluded) and take place (not cancelled or deleted): the
     * planner's. A meeting with no client is left out unless the caller hosts it; [ReportQuery.member] narrows to one host.
     */
    fun meetings(
        query: ReportQuery,
        from: Instant,
        to: Instant,
    ): List<MeetingLine>

    fun deadlineOutcomes(query: ReportQuery): List<DeadlineOutcomeLine>

    /** Invoices issued or paid in the period (ids, states, days; amounts come from billing-service). */
    fun revenueInvoices(query: ReportQuery): List<RevenueInvoice>

    fun aml(query: ReportQuery): List<AmlLine>

    /** AF36: per client group, minutes logged in the period, billable minutes, and billable minutes on invoiced jobs. */
    fun hoursBilled(query: ReportQuery): List<HoursBilledLine>

    /** Open jobs due from [from] (null: no lower bound) to [to] (null: no upper bound), the preparer's own when filtered. */
    fun jobsDue(
        query: ReportQuery,
        from: LocalDate?,
        to: LocalDate?,
    ): List<JobDueLine>

    /** Client groups with document requests still open (sent, not completed since), with the oldest sending. */
    fun openRequests(query: ReportQuery): List<OpenRequestGroup>

    /** Per assignee: triage items done in the query's period with their handling time, and the items still waiting. */
    fun responseTimes(query: ReportQuery): List<ResponseSeconds>

    /**
     * AF26: the first replies given in the query's period, per member and week, and (member and week null) all of them:
     * from the first client message after the thread's previous reply to the next reply; client messages older than
     * [since] are not looked at.
     */
    fun replyTimes(
        query: ReportQuery,
        since: Instant,
    ): List<ReplySeconds>

    /** Ratings given in the query's period, summed per member (clients: null) or per client group (member: null). */
    fun satisfaction(
        query: ReportQuery,
        byMember: Boolean,
    ): List<SatisfactionSums>

    /** When the firm's read models last took in an event, or null. */
    fun lastEventAt(firmId: UUID): Instant?
}

/** The search index: the best matches of [SearchQuery.text] the caller may see. Callers bind the firm first. */
interface SearchRepository {
    fun search(query: SearchQuery): List<SearchResult>
}
