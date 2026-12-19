package bg.taxfiller.insights.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Contract `Today`: counts only; the BFF adds the lists and labels. `invoices` only for roles that read invoices. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TodayDto(
    val memberId: String,
    val asOf: Instant,
    val myWork: MyWorkDto,
    val waitingForMyReview: WaitingForMyReviewDto,
    val risk: RiskDto,
    val myTimeThisWeek: MyTimeThisWeekDto,
    val invoices: InvoiceCountsDto? = null,
    val meetings: List<TodayMeetingDto> = emptyList(),
)

/** One of the member's meetings today: ids, instants and the status key only. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TodayMeetingDto(
    val meetingId: UUID,
    val clientId: UUID?,
    val start: Instant,
    val end: Instant?,
    val status: String,
)

data class MyWorkDto(
    val open: Int,
    val dueToday: Int,
    val overdue: Int,
    val triage: Int,
)

data class WaitingForMyReviewDto(
    val jobs: Int,
    val approvals: Int,
    val timesheets: Int,
)

data class RiskDto(
    val atRisk: Int,
    val missed: Int,
    val amlDue: Int,
    val expiring: Int,
)

/** Hours are decimal strings with two places (`23.50`). */
data class MyTimeThisWeekDto(
    val weekStart: LocalDate,
    val hours: String,
    val targetHours: String,
    val submitted: Boolean,
)

data class InvoiceCountsDto(
    val unpaid: Int,
    val overdue: Int,
)
