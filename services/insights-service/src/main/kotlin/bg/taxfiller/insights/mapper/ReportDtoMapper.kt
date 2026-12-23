package bg.taxfiller.insights.mapper

import bg.taxfiller.common.Money
import bg.taxfiller.insights.dto.AgingRowDto
import bg.taxfiller.insights.dto.AmlRowDto
import bg.taxfiller.insights.dto.DeadlineOutcomeRowDto
import bg.taxfiller.insights.dto.DeadlineRiskRowDto
import bg.taxfiller.insights.dto.DocumentWaitRowDto
import bg.taxfiller.insights.dto.HoursBilledRowDto
import bg.taxfiller.insights.dto.JobDueRowDto
import bg.taxfiller.insights.dto.MoneyDto
import bg.taxfiller.insights.dto.PlannerCapacityDto
import bg.taxfiller.insights.dto.PlannerDto
import bg.taxfiller.insights.dto.PlannerItemDto
import bg.taxfiller.insights.dto.ProfitabilityRowDto
import bg.taxfiller.insights.dto.ReplyTimeRowDto
import bg.taxfiller.insights.dto.ReportDto
import bg.taxfiller.insights.dto.ResponseTimeRowDto
import bg.taxfiller.insights.dto.RevenueGroupRowDto
import bg.taxfiller.insights.dto.RevenueRowDto
import bg.taxfiller.insights.dto.SatisfactionRowDto
import bg.taxfiller.insights.dto.SearchHitDto
import bg.taxfiller.insights.dto.SearchResultsDto
import bg.taxfiller.insights.dto.UtilisationRowDto
import bg.taxfiller.insights.dto.WipRowDto
import bg.taxfiller.insights.dto.WorkloadRowDto
import bg.taxfiller.insights.model.AgingLine
import bg.taxfiller.insights.model.AmlLine
import bg.taxfiller.insights.model.DeadlineOutcomeLine
import bg.taxfiller.insights.model.DeadlineRiskLine
import bg.taxfiller.insights.model.DocumentWaitLine
import bg.taxfiller.insights.model.HoursBilledLine
import bg.taxfiller.insights.model.JobDueLine
import bg.taxfiller.insights.model.Planner
import bg.taxfiller.insights.model.ProfitabilityLine
import bg.taxfiller.insights.model.ReplyTimeLine
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ResponseTimeLine
import bg.taxfiller.insights.model.RevenueGroupLine
import bg.taxfiller.insights.model.RevenueLine
import bg.taxfiller.insights.model.SatisfactionLine
import bg.taxfiller.insights.model.SearchResult
import bg.taxfiller.insights.model.UtilisationLine
import bg.taxfiller.insights.model.WipLine
import bg.taxfiller.insights.model.WorkloadLine
import java.math.RoundingMode

/** Reports, the planner and search hits as the contract's shapes: hours and amounts as decimal strings. */
class ReportDtoMapper {
    fun toDto(report: Report): ReportDto =
        ReportDto(
            report.name.key,
            report.asOf,
            report.from,
            report.to,
            report.rows.map(::row),
            report.totals,
            report.partial.ifEmpty { null },
        )

    fun toDto(planner: Planner): PlannerDto =
        PlannerDto(
            planner.weekStart,
            planner.weekEnd,
            planner.items.map { PlannerItemDto(it.date, it.kind, it.refId, it.memberId, it.clientId, it.state, it.start, it.end) },
            planner.capacity.map {
                PlannerCapacityDto(
                    it.memberId,
                    it.capacityHours.toPlainString(),
                    it.plannedHours.toPlainString(),
                    it.absenceHours.toPlainString(),
                )
            },
        )

    fun toDto(hits: List<SearchResult>): SearchResultsDto =
        SearchResultsDto(
            hits.map {
                SearchHitDto(it.type, it.id, it.label, it.clientId, it.state, BigDecimalRank.of(it.rank))
            },
        )

    private fun row(line: Any): Any =
        when (line) {
            is WipLine -> WipRowDto(line.clientId, line.openJobs, line.unbilledHours.toPlainString())
            is WorkloadLine ->
                WorkloadRowDto(
                    line.memberId,
                    line.openJobs,
                    line.plannedHours.toPlainString(),
                    line.capacityHours.toPlainString(),
                    line.absenceHours.toPlainString(),
                )
            is AgingLine -> AgingRowDto(line.clientId, line.bucket, line.invoices, money(line.amount))
            is UtilisationLine -> UtilisationRowDto(line.memberId, line.billableHours.toPlainString(), line.availableHours.toPlainString())
            is DeadlineRiskLine ->
                DeadlineRiskRowDto(line.deadlineId, line.jobId, line.clientId, line.assigneeId, line.due, line.state, line.daysLeft)
            is DeadlineOutcomeLine -> DeadlineOutcomeRowDto(line.memberId, line.met, line.late, line.missed, line.open)
            else -> otherRow(line)
        }

    private fun otherRow(line: Any): Any =
        when (line) {
            is RevenueLine ->
                RevenueRowDto(
                    line.issued.currency.name,
                    line.invoicesIssued,
                    money(line.issued),
                    line.invoicesPaid,
                    money(line.paid),
                    money(line.unpaid),
                )
            is AmlLine -> AmlRowDto(line.state, line.files)
            is HoursBilledLine ->
                HoursBilledRowDto(
                    line.clientId,
                    line.loggedHours.toPlainString(),
                    line.billableHours.toPlainString(),
                    line.billedHours.toPlainString(),
                )
            is ProfitabilityLine ->
                ProfitabilityRowDto(
                    line.clientId,
                    line.billableHours.toPlainString(),
                    line.billedHours.toPlainString(),
                    line.unbilledHours.toPlainString(),
                    line.issued?.let(::money),
                    line.ratePerHour?.let(::money),
                    line.fees?.billableValue?.let(::money),
                    line.fees?.billedValue?.let(::money),
                    line.fees?.wipFees?.let(::money),
                    line.fees?.unratedHours?.toPlainString(),
                    line.fees?.cost?.let(::money),
                    line.fees?.margin?.let(::money),
                    line.fees?.realisedMargin?.let(::money),
                )
            is RevenueGroupLine ->
                RevenueGroupRowDto(
                    line.clientId,
                    line.issued.currency.name,
                    line.invoicesIssued,
                    money(line.issued),
                    line.invoicesPaid,
                    money(line.paid),
                )
            is JobDueLine -> JobDueRowDto(line.jobId, line.clientId, line.preparerId, line.status, line.due, line.daysLeft)
            is DocumentWaitLine -> DocumentWaitRowDto(line.clientId, line.openRequests, line.waitingSince, line.waitingDays)
            is ResponseTimeLine ->
                ResponseTimeRowDto(
                    line.memberId,
                    line.handled,
                    line.averageHours.toPlainString(),
                    line.medianHours.toPlainString(),
                    line.waiting,
                )
            is ReplyTimeLine ->
                ReplyTimeRowDto(
                    line.memberId,
                    line.weekStart,
                    line.replies,
                    line.medianHours.toPlainString(),
                    line.p90Hours.toPlainString(),
                )
            is SatisfactionLine ->
                SatisfactionRowDto(line.memberId, line.clientId, line.ratings, line.average.toPlainString(), line.positive, line.negative)
            else -> error("no row shape for ${line::class.simpleName}")
        }

    private fun money(value: Money): MoneyDto =
        MoneyDto(value.amount.setScale(2, RoundingMode.HALF_UP).toPlainString(), value.currency.name)
}

/** A search rank with three decimals (stable output, no float noise). */
internal object BigDecimalRank {
    private const val PLACES = 3

    fun of(rank: Double): Double =
        java.math.BigDecimal
            .valueOf(rank)
            .setScale(PLACES, RoundingMode.HALF_UP)
            .toDouble()
}
