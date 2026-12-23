package bg.taxfiller.insights.dto

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * The query parameters of `GET /v1/reports/{name}` (contract `parameters`), bound from the query string as text: the
 * service checks them (400 `invalid_period`, `invalid_client`, `invalid_member`).
 */
data class ReportFilters(
    val from: String? = null,
    val to: String? = null,
    val client: String? = null,
    val member: String? = null,
)

/** Contract `Report`: rows of the report's own shape, totals as decimal strings (amounts keyed `amount.<currency>`), `partial` when billing-service's amounts are missing. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ReportDto(
    val name: String,
    val asOf: Instant,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val rows: List<Any>,
    val totals: Map<String, String>,
    /** Sections left unfilled (`amounts`: billing-service did not answer); absent when the report is whole. */
    val partial: List<String>? = null,
)

/** Contract `Money`: a decimal string with its currency. */
data class MoneyDto(
    val amount: String,
    val currency: String,
)

data class WipRowDto(
    val clientId: UUID,
    val openJobs: Int,
    val unbilledHours: String,
)

data class WorkloadRowDto(
    val memberId: String,
    val openJobs: Int,
    val plannedHours: String,
    val capacityHours: String,
    val absenceHours: String,
)

data class AgingRowDto(
    val clientId: UUID,
    val bucket: String,
    val invoices: Int,
    val amount: MoneyDto,
)

data class UtilisationRowDto(
    val memberId: String,
    val billableHours: String,
    val availableHours: String,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class DeadlineRiskRowDto(
    val deadlineId: UUID,
    val jobId: UUID?,
    val clientId: UUID?,
    val assigneeId: String?,
    val due: LocalDate,
    val state: String,
    val daysLeft: Int,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class DeadlineOutcomeRowDto(
    val memberId: String?,
    val met: Int,
    val late: Int,
    val missed: Int,
    val open: Int,
)

data class RevenueRowDto(
    val currency: String,
    val invoicesIssued: Int,
    val issued: MoneyDto,
    val invoicesPaid: Int,
    val paid: MoneyDto,
    val unpaid: MoneyDto,
)

/** Contract `HoursBilledRow` (`hours-billed`, AF36): hours as decimal strings with two places. */
data class HoursBilledRowDto(
    val clientId: UUID,
    val loggedHours: String,
    val billableHours: String,
    val billedHours: String,
)

/**
 * Contract `ProfitabilityRow` (`profitability`, AF36, AF24): hours with two places; `issued` and `ratePerHour` are left out when there is no
 * revenue (or no hours); the fee values (`billableValue`, `billedValue`, `wipFees`, `unratedHours`) come with `firm.time_tracking`, and
 * `cost`, `margin` and `realisedMargin` only for a caller with `firm.manage`.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class ProfitabilityRowDto(
    val clientId: UUID,
    val billableHours: String,
    val billedHours: String,
    val unbilledHours: String,
    val issued: MoneyDto?,
    val ratePerHour: MoneyDto?,
    val billableValue: MoneyDto? = null,
    val billedValue: MoneyDto? = null,
    val wipFees: MoneyDto? = null,
    val unratedHours: String? = null,
    val cost: MoneyDto? = null,
    val margin: MoneyDto? = null,
    val realisedMargin: MoneyDto? = null,
)

/** Contract `RevenueGroupRow` (`revenue-by-client`), one currency a row. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class RevenueGroupRowDto(
    val clientId: UUID,
    val currency: String,
    val invoicesIssued: Int,
    val issued: MoneyDto,
    val invoicesPaid: Int,
    val paid: MoneyDto,
)

/** Contract `JobDueRow` (`overdue-work`, `deadlines-upcoming`): `daysLeft` is negative for overdue work. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class JobDueRowDto(
    val jobId: UUID,
    val clientId: UUID?,
    val assigneeId: String?,
    val status: String,
    val due: LocalDate,
    val daysLeft: Int,
)

data class DocumentWaitRowDto(
    val clientId: UUID,
    val openRequests: Int,
    val waitingSince: LocalDate,
    val waitingDays: Int,
)

data class ResponseTimeRowDto(
    val memberId: String,
    val handled: Int,
    val averageHours: String,
    val medianHours: String,
    val waiting: Int,
)

/** Contract `ReplyTimeRow` (AF26): hours with two places. */
data class ReplyTimeRowDto(
    val memberId: String,
    val weekStart: LocalDate,
    val replies: Int,
    val medianHours: String,
    val p90Hours: String,
)

/** Contract `SatisfactionRow`: `memberId` in the by-member report, `clientId` in the by-client one; `average` is 1 to 5, two places. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class SatisfactionRowDto(
    val memberId: String?,
    val clientId: UUID?,
    val ratings: Int,
    val average: String,
    val positive: Int,
    val negative: Int,
)

data class AmlRowDto(
    val state: String,
    val files: Int,
)

/** Contract `Planner`: the week's items per day and each member's capacity. */
data class PlannerDto(
    val weekStart: LocalDate,
    val weekEnd: LocalDate,
    val items: List<PlannerItemDto>,
    val capacity: List<PlannerCapacityDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class PlannerItemDto(
    val date: LocalDate,
    val kind: String,
    val refId: UUID,
    val memberId: String?,
    val clientId: UUID?,
    val state: String?,
    val startsAt: Instant? = null,
    val endsAt: Instant? = null,
)

data class PlannerCapacityDto(
    val memberId: String,
    val capacityHours: String,
    val plannedHours: String,
    val absenceHours: String,
)

/** Contract `SearchResults`. */
data class SearchResultsDto(
    val items: List<SearchHitDto>,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class SearchHitDto(
    val type: String,
    val id: UUID,
    val label: String,
    val clientId: UUID?,
    val state: String?,
    val rank: Double,
)
