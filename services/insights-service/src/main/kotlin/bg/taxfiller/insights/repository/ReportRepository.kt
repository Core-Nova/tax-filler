package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.AmlLine
import bg.taxfiller.insights.model.DeadlineOutcomeLine
import bg.taxfiller.insights.model.DeadlineRow
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.OpenInvoice
import bg.taxfiller.insights.model.PlannedJob
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.RevenueInvoice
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

    fun deadlineOutcomes(query: ReportQuery): List<DeadlineOutcomeLine>

    /** Invoices issued or paid in the period (ids, states, days; amounts come from billing-service). */
    fun revenueInvoices(query: ReportQuery): List<RevenueInvoice>

    fun aml(query: ReportQuery): List<AmlLine>

    /** When the firm's read models last took in an event, or null. */
    fun lastEventAt(firmId: UUID): Instant?
}

/** The search index: the best matches of [SearchQuery.text] the caller may see. Callers bind the firm first. */
interface SearchRepository {
    fun search(query: SearchQuery): List<SearchResult>
}
