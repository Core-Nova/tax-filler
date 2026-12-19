package bg.taxfiller.insights.model

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The Today page's product defaults (`taxfiller.insights.today`). */
data class TodaySettings(
    val zone: java.time.ZoneId,
    val atRiskDays: Long,
    val expiringDays: Long,
    val targetHours: BigDecimal,
)

/**
 * Whose day is asked for and who asks: [memberId] is the member's account id (token `sub`). [viewer] is the caller's
 * account id; [seeRestricted] whether their role sees restricted clients they are not assigned to. The sections the
 * caller's roles do not cover ([invoices], [aml], [timesheets]) are not counted at all.
 */
data class TodayQuery(
    val firmId: UUID,
    val memberId: String,
    val viewer: String,
    val seeRestricted: Boolean,
    val sections: TodaySections,
    val window: TodayWindow,
)

/** Which permission-bound sections the caller may see. */
data class TodaySections(
    val invoices: Boolean,
    val aml: Boolean,
    val timesheets: Boolean,
    val triage: Boolean = false,
)

/** The dates the counts are taken at: today, the ISO week and how far ahead "at risk" and "expiring" look. */
data class TodayWindow(
    val today: LocalDate,
    val week: String,
    val weekStart: LocalDate,
    val atRiskUntil: LocalDate,
    val expiringUntil: LocalDate,
    /** The instants today starts and ends at in the firm's time zone: the range of "today's meetings" (end excluded). */
    val dayStart: Instant,
    val dayEnd: Instant,
)

/** The counts behind the Today page (contract `Today`); [invoices] only for a caller who may read invoices. */
data class Today(
    val memberId: String,
    val asOf: Instant,
    val myWork: MyWork,
    val waitingForMyReview: WaitingForReview,
    val risk: Risk,
    val myTimeThisWeek: WeekTime,
    val invoices: InvoiceCounts?,
    val meetings: List<MeetingEntry> = emptyList(),
)

/** One meeting of the member's day: ids, instants and the status code only (never a title, place or notes). */
data class MeetingEntry(
    val meetingId: UUID,
    val clientId: UUID?,
    val start: Instant,
    val end: Instant?,
    val status: String,
)

data class MyWork(
    val open: Int,
    val dueToday: Int,
    val overdue: Int,
    /** Triage items assigned to the member and waiting (AX12; 0 for roles without `triage.manage`). */
    val triage: Int = 0,
)

data class WaitingForReview(
    val jobs: Int,
    val approvals: Int,
    val timesheets: Int,
)

data class Risk(
    val atRisk: Int,
    val missed: Int,
    val amlDue: Int,
    val expiring: Int,
)

data class WeekTime(
    val weekStart: LocalDate,
    val hours: BigDecimal,
    val targetHours: BigDecimal,
    val submitted: Boolean,
)

data class InvoiceCounts(
    val unpaid: Int,
    val overdue: Int,
)
