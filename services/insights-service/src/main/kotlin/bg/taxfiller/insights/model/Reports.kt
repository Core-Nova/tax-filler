package bg.taxfiller.insights.model

import bg.taxfiller.common.Money
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/** 400 with a stable code (`invalid_period`, `period_too_long`, `invalid_week`, `query_too_short`, ...). */
class BadInputException(
    code: String,
) : ProblemException(HttpStatus.BAD_REQUEST, code, "Bad request")

/** The reports by their contract name (`ReportName`); an unknown name is 404. */
enum class ReportName(
    val key: String,
) {
    WIP("wip"),
    WORKLOAD("workload"),
    AGING("aging"),
    UTILISATION("utilisation"),
    DEADLINES_AT_RISK("deadlines-at-risk"),
    DEADLINES("deadlines"),
    REVENUE("revenue"),
    AML("aml"),
    OVERDUE_WORK("overdue-work"),
    DEADLINES_UPCOMING("deadlines-upcoming"),
    DOCUMENTS_WAITING("documents-waiting"),
    RESPONSE_TIMES("response-times"),
    SATISFACTION_BY_MEMBER("satisfaction-by-member"),
    SATISFACTION_BY_CLIENT("satisfaction-by-client"),
    HOURS_BILLED("hours-billed"),
    REVENUE_BY_CLIENT("revenue-by-client"),
    PROFITABILITY("profitability"),
    REPLY_TIMES("reply-times"),
    ;

    /** The reports whose rows name members: a role without `firm.manage` reads only its own rows (AF26). */
    val byMember: Boolean get() = this in MEMBER_REPORTS

    /** The feature flag a report sits behind (404 while it is off for the firm), or null. */
    val flag: String?
        get() =
            when (this) {
                in FEEDBACK_REPORTS -> FeatureFlags.FEEDBACK
                in FIRM_REPORTS -> FeatureFlags.REPORTS
                else -> null
            }

    /** The reports with amounts, which read invoice totals from billing-service. */
    val hasAmounts: Boolean get() = this in AMOUNT_REPORTS

    companion object {
        fun of(key: String): ReportName? = entries.firstOrNull { it.key == key }

        private val FEEDBACK_REPORTS = setOf(SATISFACTION_BY_MEMBER, SATISFACTION_BY_CLIENT)
        private val FIRM_REPORTS = setOf(HOURS_BILLED, REVENUE_BY_CLIENT, PROFITABILITY, REPLY_TIMES)
        private val AMOUNT_REPORTS = setOf(AGING, REVENUE, REVENUE_BY_CLIENT, PROFITABILITY)
        private val MEMBER_REPORTS =
            setOf(
                WORKLOAD,
                UTILISATION,
                DEADLINES,
                OVERDUE_WORK,
                RESPONSE_TIMES,
                SATISFACTION_BY_MEMBER,
                SATISFACTION_BY_CLIENT,
                HOURS_BILLED,
                REPLY_TIMES,
            )
    }
}

/**
 * Who reads what: the firm, the caller's account id ([viewer]) and whether their role sees restricted clients they
 * are not assigned to; the period [from]..[to] (both included), [today], and the optional client and member filters.
 */
data class ReportQuery(
    val firmId: UUID,
    val viewer: String,
    val seeRestricted: Boolean,
    val from: LocalDate,
    val to: LocalDate,
    val today: LocalDate,
    val client: UUID?,
    val member: String?,
    /** The firm's time zone: the days of "today", of the period and of when something happened. */
    val zone: ZoneId = ZoneOffset.UTC,
)

/** How a CSV export is laid out: the field separator and whether a decimal number is written with a comma (Bulgarian Excel) or a point. */
data class CsvFormat(
    val delimiter: Char,
    val decimalComma: Boolean,
)

/**
 * The weekly working hours the firm set (AF36): [default] for members without their own hours (null: none set, the
 * configured hours per day apply) and [members] by account id. A day is a fifth of a week.
 */
data class CapacityHours(
    val default: BigDecimal?,
    val members: Map<String, BigDecimal>,
) {
    /** The working hours of one day of [member]: a fifth of their own weekly hours, else of the default, else [fallback]. */
    fun perDay(
        member: String,
        fallback: BigDecimal,
    ): BigDecimal = (members[member] ?: default)?.divide(WORKING_DAYS, SCALE, RoundingMode.HALF_UP) ?: fallback

    private companion object {
        val WORKING_DAYS: BigDecimal = BigDecimal.valueOf(5)
        const val SCALE = 4
    }
}

/** One report: rows of the report's own shape (below) and sums over them (amounts keyed `amount.<currency>`). */
data class Report(
    val name: ReportName,
    val asOf: Instant,
    val from: LocalDate?,
    val to: LocalDate?,
    val rows: List<Any>,
    val totals: Map<String, String>,
    /** Sections that could not be filled (`amounts`: billing-service did not answer); empty when the report is whole. */
    val partial: List<String> = emptyList(),
)

data class WipLine(
    val clientId: UUID,
    val openJobs: Int,
    val unbilledHours: BigDecimal,
)

data class WorkloadLine(
    val memberId: String,
    val openJobs: Int,
    val plannedHours: BigDecimal,
    val capacityHours: BigDecimal,
    val absenceHours: BigDecimal,
)

/** Open invoices of one client group in one days-overdue bucket and one currency (amounts never mix currencies). */
data class AgingLine(
    val clientId: UUID,
    val bucket: String,
    val invoices: Int,
    val amount: Money,
)

data class UtilisationLine(
    val memberId: String,
    val billableHours: BigDecimal,
    val availableHours: BigDecimal,
)

data class DeadlineRiskLine(
    val deadlineId: UUID,
    val jobId: UUID?,
    val clientId: UUID?,
    val assigneeId: String?,
    val due: LocalDate,
    val state: String,
    val daysLeft: Int,
)

/** Jobs due in the period per preparer: filed by the due date, filed late, missed (not filed, past due), still open. */
data class DeadlineOutcomeLine(
    val memberId: String?,
    val met: Int,
    val late: Int,
    val missed: Int,
    val open: Int,
)

/** Revenue of the period in one currency: issued, paid, and what of the issued is still unpaid. */
data class RevenueLine(
    val invoicesIssued: Int,
    val issued: Money,
    val invoicesPaid: Int,
    val paid: Money,
    val unpaid: Money,
)

/** AF36: hours of the period per client group: everything logged, the billable part, and the billable part on invoiced jobs. */
data class HoursBilledLine(
    val clientId: UUID,
    val loggedHours: BigDecimal,
    val billableHours: BigDecimal,
    val billedHours: BigDecimal,
)

/** AF36: one client group's period: billable, billed and unbilled (WIP) hours, the revenue issued in a currency, its rate per hour and, with time tracking on, [fees]. */
data class ProfitabilityLine(
    val clientId: UUID,
    val billableHours: BigDecimal,
    val billedHours: BigDecimal,
    val unbilledHours: BigDecimal,
    val issued: Money?,
    val ratePerHour: Money?,
    val fees: FeeValues? = null,
)

/**
 * AF24: what the period's billable time is worth in one currency, at the rates of the day it was logged: all of it
 * ([billableValue]), the part on invoiced jobs ([billedValue]) and the rest, the work in progress in fees ([wipFees]).
 * [unratedHours] are billable hours with no rate. [cost], [margin] (billable value less cost) and [realisedMargin] (revenue
 * issued less cost) are null unless the caller holds `firm.manage`; the cost covers the hours that had a cost rate.
 */
data class FeeValues(
    val billableValue: Money,
    val billedValue: Money,
    val wipFees: Money,
    val unratedHours: BigDecimal,
    val cost: Money?,
    val margin: Money?,
    val realisedMargin: Money?,
)

/** AF36: revenue of the period in one currency for one client group. */
data class RevenueGroupLine(
    val clientId: UUID,
    val invoicesIssued: Int,
    val issued: Money,
    val invoicesPaid: Int,
    val paid: Money,
)

/** An open job with a due date: overdue (`daysLeft` below zero) or coming up in the next days. */
data class JobDueLine(
    val jobId: UUID,
    val clientId: UUID?,
    val preparerId: String?,
    val status: String,
    val due: LocalDate,
    val daysLeft: Int,
)

/** A client group with document requests still open: how many, since when (the oldest one) and for how many days. */
data class DocumentWaitLine(
    val clientId: UUID,
    val openRequests: Int,
    val waitingSince: LocalDate,
    val waitingDays: Int,
)

/** One client group's oldest open request as the repository reads it (the day is worked out in the firm's time zone). */
data class OpenRequestGroup(
    val clientId: UUID,
    val openRequests: Int,
    val oldestSentAt: Instant,
)

/** A member's triage inbox in the period: items handled (done) with how long they took, and items still waiting. */
data class ResponseTimeLine(
    val memberId: String,
    val handled: Int,
    val averageHours: BigDecimal,
    val medianHours: BigDecimal,
    val waiting: Int,
)

/** Handling times of a member's triage items in seconds, as the repository reads them. */
data class ResponseSeconds(
    val memberId: String,
    val handled: Int,
    val averageSeconds: Double,
    val medianSeconds: Double,
    val waiting: Int,
)

/**
 * AF26: a member's first replies in one week (Monday [weekStart], the firm's days): how many, and the median and 90th
 * percentile of the hours from the client's message to that reply.
 */
data class ReplyTimeLine(
    val memberId: String,
    val weekStart: LocalDate,
    val replies: Int,
    val medianHours: BigDecimal,
    val p90Hours: BigDecimal,
)

/**
 * First-reply times as the repository reads them, in seconds: one member's week, or (both null) all the rows together.
 * The percentiles are null when there is no reply.
 */
data class ReplySeconds(
    val memberId: String?,
    val weekStart: LocalDate?,
    val replies: Int,
    val medianSeconds: Double?,
    val p90Seconds: Double?,
)

/** Ratings (1 to 5) clients gave in the period: [memberId] for the by-member report, [clientId] for the by-client one. */
data class SatisfactionLine(
    val memberId: String?,
    val clientId: UUID?,
    val ratings: Int,
    val average: BigDecimal,
    val positive: Int,
    val negative: Int,
)

/** The sums over a group of ratings as the repository reads them: [total] is the sum of the scores. */
data class SatisfactionSums(
    val memberId: String?,
    val clientId: UUID?,
    val ratings: Int,
    val total: Int,
    val positive: Int,
    val negative: Int,
)

data class AmlLine(
    val state: String,
    val files: Int,
)

/** What a member's capacity is computed from: their absences and the open jobs they prepare, with budgets and time spent. */
data class PlannedJob(
    val jobId: UUID,
    val memberId: String,
    val clientId: UUID?,
    val status: String,
    val due: LocalDate?,
    val budgetHours: BigDecimal?,
    val spentHours: BigDecimal,
)

/** A deadline at risk or missed, with its job's preparer (null when none). */
data class DeadlineRow(
    val deadlineId: UUID,
    val jobId: UUID?,
    val clientId: UUID?,
    val assigneeId: String?,
    val due: LocalDate,
    val state: String,
)

/** An open issued invoice: its id, client group and how many days past due it is at the report date (no amount). */
data class OpenInvoice(
    val invoiceId: UUID,
    val clientId: UUID,
    val daysOverdue: Int,
)

/** An invoice issued or paid in a report period: its state and the days (no amount, billing-service has it). */
data class RevenueInvoice(
    val invoiceId: UUID,
    val status: String,
    val issuedOn: LocalDate?,
    val paidOn: LocalDate?,
    val clientId: UUID? = null,
)

data class MemberAbsence(
    val memberId: String,
    val from: LocalDate,
    val to: LocalDate,
    val absenceId: UUID,
)

/** A meeting that takes place in a planner week: ids, instants and the status code only. */
data class MeetingLine(
    val meetingId: UUID,
    val hostId: String?,
    val clientId: UUID?,
    val start: Instant,
    val end: Instant?,
    val status: String,
)

/** The planner's week for the caller; [member] narrows it to one member. */
data class PlannerQuery(
    val firmId: UUID,
    val viewer: String,
    val seeRestricted: Boolean,
    val weekStart: LocalDate,
    val member: String?,
)

data class PlannerEntry(
    val date: LocalDate,
    val kind: String,
    val refId: UUID,
    val memberId: String?,
    val clientId: UUID?,
    val state: String?,
    /** Meetings only: when it starts and ends. */
    val start: Instant? = null,
    val end: Instant? = null,
)

/** One member's week by the shared capacity formula. */
data class PlannerCapacity(
    val memberId: String,
    val capacityHours: BigDecimal,
    val plannedHours: BigDecimal,
    val absenceHours: BigDecimal,
)

data class Planner(
    val weekStart: LocalDate,
    val weekEnd: LocalDate,
    val items: List<PlannerEntry>,
    val capacity: List<PlannerCapacity>,
)

/** A search: the normalised text, the types asked for (empty: all) and how many hits at most. */
data class SearchQuery(
    val firmId: UUID,
    val viewer: String,
    val seeRestricted: Boolean,
    val text: String,
    val types: List<String>,
    val limit: Int,
)

data class SearchResult(
    val type: String,
    val id: UUID,
    val label: String,
    val clientId: UUID?,
    val state: String?,
    val rank: Double,
)

/** The planner's item kinds and the aging buckets (contract enums). */
object PlannerKinds {
    const val JOB_DUE = "job_due"
    const val DEADLINE = "deadline"
    const val ABSENCE = "absence"
    const val MEETING = "meeting"
}
