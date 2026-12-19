package bg.taxfiller.insights.service

import bg.taxfiller.insights.entity.TodayCountsRow
import bg.taxfiller.insights.model.FactCodes
import bg.taxfiller.insights.model.InvoiceCounts
import bg.taxfiller.insights.model.MeetingEntry
import bg.taxfiller.insights.model.MyWork
import bg.taxfiller.insights.model.Risk
import bg.taxfiller.insights.model.Today
import bg.taxfiller.insights.model.TodayQuery
import bg.taxfiller.insights.model.TodaySections
import bg.taxfiller.insights.model.TodaySettings
import bg.taxfiller.insights.model.TodayWindow
import bg.taxfiller.insights.model.WaitingForReview
import bg.taxfiller.insights.model.WeekTime
import bg.taxfiller.insights.repository.TodayRepository
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.IsoFields
import java.time.temporal.TemporalAdjusters
import java.util.UUID

/**
 * The counts behind one member's Today page (`GET /v1/today/{memberId}`), from the read models. A member reads their
 * own day; another member's needs a partner (`firm.manage`, else 403 `permission_missing`) and a member of the
 * caller's firm (else 404). Every count covers only what the caller may see: restricted clients they are not assigned
 * to are left out, and the invoice, AML and timesheet counts only exist for roles that may read them. The member's
 * meetings that start today are listed (ids, times and status only), by the same access rule.
 */
class TodayService(
    private val reader: TodayRepository,
    private val transactions: FirmTransactions,
    private val permissions: FirmPermissions,
    private val settings: TodaySettings,
    private val clock: Clock,
) {
    fun today(
        principal: Principal,
        memberId: String,
    ): Today {
        val firm = FirmClaims.firmOrNull(principal) ?: throw NotFoundException()
        val member = runCatching { UUID.fromString(memberId).toString() }.getOrNull() ?: throw NotFoundException()
        if (member != principal.subject) requireOtherMember(principal, firm, member)
        val query = TodayQuery(firm, member, principal.subject, seesRestricted(principal), sections(principal), window())
        val row = transactions.inFirm(firm) { reader.counts(query) }
        return assemble(query, row)
    }

    private fun requireOtherMember(
        principal: Principal,
        firm: UUID,
        member: String,
    ) {
        if (!permissions.decide(principal, Permission.FIRM_MANAGE)) throw ForbiddenException(PERMISSION_MISSING)
        if (!transactions.inFirm(firm) { reader.isMember(firm, member) }) throw NotFoundException()
    }

    private fun seesRestricted(principal: Principal): Boolean = permissions.roleHolds(principal, Permission.CLIENT_RESTRICTED_READ)

    private fun sections(principal: Principal): TodaySections =
        TodaySections(
            invoices = permissions.roleHolds(principal, Permission.INVOICE_READ),
            aml = permissions.roleHolds(principal, Permission.AML_READ),
            timesheets = permissions.roleHolds(principal, Permission.TIME_APPROVE),
            triage = permissions.roleHolds(principal, Permission.TRIAGE_MANAGE),
        )

    private fun window(): TodayWindow {
        val today = LocalDate.now(clock.withZone(settings.zone))
        val week = "%d-W%02d".format(today.get(IsoFields.WEEK_BASED_YEAR), today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR))
        return TodayWindow(
            today,
            week,
            today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)),
            today.plusDays(settings.atRiskDays),
            today.plusDays(settings.expiringDays),
            today.atStartOfDay(settings.zone).toInstant(),
            today.plusDays(1).atStartOfDay(settings.zone).toInstant(),
        )
    }

    private fun assemble(
        query: TodayQuery,
        row: TodayCountsRow,
    ): Today {
        val jobs = row.jobs
        val week = row.week
        val minutes = row.entryMinutes ?: (week?.minutes ?: 0).toLong()
        val hours = BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)
        return Today(
            memberId = query.memberId,
            asOf = row.lastEventAt ?: clock.instant(),
            myWork = MyWork(jobs.open, jobs.dueToday, jobs.overdue, row.items.triage),
            waitingForMyReview = WaitingForReview(jobs.review, row.items.approvals, row.timesheetsToApprove),
            risk = Risk(jobs.atRisk, jobs.missed, row.items.amlDue, row.items.expiring),
            myTimeThisWeek =
                WeekTime(
                    query.window.weekStart,
                    hours,
                    settings.targetHours.setScale(2, RoundingMode.HALF_UP),
                    week?.state in SUBMITTED,
                ),
            invoices = row.invoices?.let { InvoiceCounts(it.unpaid, it.overdue) },
            meetings = row.meetings.map { MeetingEntry(it.meetingId, it.clientId, it.start, it.end, it.status) },
        )
    }

    private companion object {
        const val PERMISSION_MISSING = "permission_missing"
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
        val SUBMITTED = setOf(FactCodes.WEEK_SUBMITTED, FactCodes.WEEK_APPROVED)
    }
}
