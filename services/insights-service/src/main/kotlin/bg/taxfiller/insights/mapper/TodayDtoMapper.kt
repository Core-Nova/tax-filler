package bg.taxfiller.insights.mapper

import bg.taxfiller.insights.dto.InvoiceCountsDto
import bg.taxfiller.insights.dto.MyTimeThisWeekDto
import bg.taxfiller.insights.dto.MyWorkDto
import bg.taxfiller.insights.dto.RiskDto
import bg.taxfiller.insights.dto.TodayDto
import bg.taxfiller.insights.dto.TodayMeetingDto
import bg.taxfiller.insights.dto.WaitingForMyReviewDto
import bg.taxfiller.insights.model.Today

/** The Today model as the contract's `Today` (hours as decimal strings). */
class TodayDtoMapper {
    fun toDto(today: Today): TodayDto =
        TodayDto(
            memberId = today.memberId,
            asOf = today.asOf,
            myWork = MyWorkDto(today.myWork.open, today.myWork.dueToday, today.myWork.overdue, today.myWork.triage),
            waitingForMyReview =
                WaitingForMyReviewDto(
                    today.waitingForMyReview.jobs,
                    today.waitingForMyReview.approvals,
                    today.waitingForMyReview.timesheets,
                ),
            risk = RiskDto(today.risk.atRisk, today.risk.missed, today.risk.amlDue, today.risk.expiring),
            myTimeThisWeek =
                MyTimeThisWeekDto(
                    today.myTimeThisWeek.weekStart,
                    today.myTimeThisWeek.hours.toPlainString(),
                    today.myTimeThisWeek.targetHours.toPlainString(),
                    today.myTimeThisWeek.submitted,
                ),
            invoices = today.invoices?.let { InvoiceCountsDto(it.unpaid, it.overdue) },
            meetings = today.meetings.map { TodayMeetingDto(it.meetingId, it.clientId, it.start, it.end, it.status) },
        )
}
