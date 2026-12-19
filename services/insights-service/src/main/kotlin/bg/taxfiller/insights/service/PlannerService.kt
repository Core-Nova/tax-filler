package bg.taxfiller.insights.service

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.insights.model.BadInputException
import bg.taxfiller.insights.model.MeetingLine
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.Planner
import bg.taxfiller.insights.model.PlannerCapacity
import bg.taxfiller.insights.model.PlannerEntry
import bg.taxfiller.insights.model.PlannerKinds
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.repository.ReportRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException

/**
 * `GET /v1/planner` (`report.read`): what falls on each day of one week (Monday to Sunday), for the clients the caller
 * may see: open jobs due (`job_due`, the preparer), deadlines of open jobs (`deadline`) and members' absences (one
 * `absence` item per day away) and meetings (`meeting`, from `work.meeting.changed.v1`: the host's, on the day they
 * start in the firm's time zone, none cancelled or deleted; the event names no other participants).
 * `capacity` is each member's week by the shared formula ([WeekCapacity], as work-service's `/v1/capacity`): the
 * firm's active members and everyone with an item, or the one member asked for.
 */
class PlannerService(
    private val reports: ReportRepository,
    private val transactions: FirmTransactions,
    private val permissions: FirmPermissions,
    private val builder: ReportBuilder,
    private val settings: ReportSettings,
    private val clock: Clock,
) {
    fun week(
        principal: Principal,
        week: String?,
        member: String?,
    ): Planner {
        val firm = firmOf(principal)
        val day =
            if (week.isNullOrBlank()) {
                LocalDate.now(clock.withZone(settings.zone))
            } else {
                try {
                    LocalDate.parse(week.trim())
                } catch (_: DateTimeParseException) {
                    throw BadInputException("invalid_week")
                }
            }
        val monday = WeekCapacity.mondayOf(day)
        val sunday = monday.plusDays(WeekCapacity.DAYS_IN_WEEK - 1)
        val query =
            ReportQuery(
                firm,
                principal.subject,
                permissions.roleHolds(principal, Permission.CLIENT_RESTRICTED_READ),
                monday,
                sunday,
                day,
                null,
                uuidOf(member, "invalid_member"),
            )
        return transactions.inFirm(firm) { plan(query) }
    }

    private fun plan(query: ReportQuery): Planner {
        val monday = query.from
        val jobs = reports.openJobs(query)
        val absences = reports.absences(query.firmId, monday, query.to).filter { query.member == null || it.memberId == query.member }
        val due = jobs.filter { job -> job.due?.let { !it.isBefore(monday) && !it.isAfter(query.to) } == true }
        val items =
            due.map { PlannerEntry(it.due!!, PlannerKinds.JOB_DUE, it.jobId, it.memberId, it.clientId, it.status) } +
                reports.deadlinesDue(query, monday, query.to).map {
                    PlannerEntry(it.due, PlannerKinds.DEADLINE, it.deadlineId, it.assigneeId, it.clientId, it.state)
                } + absences.flatMap { daysAway(it, monday, query.to) } + meetingEntries(query)
        val members =
            query.member?.let { listOf(it) }
                ?: (reports.activeMembers(query.firmId) + items.mapNotNull { it.memberId }).distinct().sorted()
        val hours = reports.capacityHours(query.firmId)
        val capacity =
            members.map { member ->
                val own = jobs.filter { it.memberId == member }
                val week = builder.weekOf(monday, own, absences.filter { it.memberId == member }, hours.perDay(member, builder.hoursPerDay))
                PlannerCapacity(member, scaled(week.capacityHours), scaled(week.plannedHours), scaled(week.absenceHours))
            }
        val sorted = items.sortedWith(compareBy({ it.date }, { it.kind }, { it.refId }))
        return Planner(monday, query.to, sorted, capacity)
    }

    private fun meetingEntries(query: ReportQuery): List<PlannerEntry> {
        val zone = settings.zone
        val from = query.from.atStartOfDay(zone).toInstant()
        val after = query.to.plusDays(1)
        val until = after.atStartOfDay(zone).toInstant()
        return reports.meetings(query, from, until).map { entry(it) }
    }

    private fun entry(meeting: MeetingLine) =
        PlannerEntry(
            meeting.start.atZone(settings.zone).toLocalDate(),
            PlannerKinds.MEETING,
            meeting.meetingId,
            meeting.hostId,
            meeting.clientId,
            meeting.status,
            meeting.start,
            meeting.end,
        )

    private fun daysAway(
        absence: MemberAbsence,
        from: LocalDate,
        to: LocalDate,
    ): List<PlannerEntry> =
        generateSequence(maxOf(from, absence.from)) { it.plusDays(1) }
            .takeWhile { !it.isAfter(minOf(to, absence.to)) }
            .map { PlannerEntry(it, PlannerKinds.ABSENCE, absence.absenceId, absence.memberId, null, null) }
            .toList()

    private fun scaled(value: java.math.BigDecimal) = value.setScale(2, RoundingMode.HALF_UP)
}
