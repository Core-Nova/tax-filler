package bg.taxfiller.insights.entity

import java.time.Instant

/** The job counts of one member's day, as one query over `job_fact` (and `deadline_fact`) returns them. */
data class JobCountsRow(
    val open: Int,
    val dueToday: Int,
    val overdue: Int,
    val review: Int,
    val atRisk: Int,
    val missed: Int,
)

/** The `today_item` counts of one member's day: approvals they wait on, AML files due, expiring authorisations. */
data class ItemCountsRow(
    val approvals: Int,
    val amlDue: Int,
    val expiring: Int,
    val triage: Int = 0,
)

/** A member's ISO week in `time_fact`. */
data class WeekRow(
    val state: String,
    val minutes: Int?,
)

/** The firm's unpaid and overdue invoices in `invoice_fact`. */
data class InvoiceCountsRow(
    val unpaid: Int,
    val overdue: Int,
)

/** Everything the Today page counts, read in one transaction; null parts are sections the caller may not see. */
data class TodayCountsRow(
    val jobs: JobCountsRow,
    val items: ItemCountsRow,
    val timesheetsToApprove: Int,
    val week: WeekRow?,
    val invoices: InvoiceCountsRow?,
    val lastEventAt: Instant?,
    /** The minutes of the member's time entries this week (null when insights knows none of them). */
    val entryMinutes: Long? = null,
    /** The member's meetings that start today, in time order. */
    val meetings: List<MeetingRow> = emptyList(),
)

/** One meeting in `meeting_fact`: ids, instants and the status code only. */
data class MeetingRow(
    val meetingId: java.util.UUID,
    val clientId: java.util.UUID?,
    val start: Instant,
    val end: Instant?,
    val status: String,
)
