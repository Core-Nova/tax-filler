package bg.taxfiller.insights.service

import bg.taxfiller.common.AbsenceDays
import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.insights.model.DeadlineRiskLine
import bg.taxfiller.insights.model.DocumentWaitLine
import bg.taxfiller.insights.model.JobDueLine
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.PlannedJob
import bg.taxfiller.insights.model.ReplyTimeLine
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.ResponseTimeLine
import bg.taxfiller.insights.model.SatisfactionLine
import bg.taxfiller.insights.model.UtilisationLine
import bg.taxfiller.insights.model.WorkloadLine
import bg.taxfiller.insights.repository.ReportRepository
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Builds the reports without amounts from the read models, inside the caller's firm transaction (aging and revenue are
 * [MoneyReports]: they need billing-service's totals). Hours are decimals with two places.
 * Capacity (workload, utilisation) is libs/common's [WeekCapacity], the formula work-service's `/v1/capacity` uses.
 */
class ReportBuilder(
    private val reports: ReportRepository,
    val hoursPerDay: BigDecimal,
) {
    fun build(
        name: ReportName,
        query: ReportQuery,
    ): Report =
        when (name) {
            ReportName.WIP -> wip(query)
            ReportName.WORKLOAD -> workload(query)
            ReportName.UTILISATION -> utilisation(query)
            ReportName.DEADLINES_AT_RISK -> deadlinesAtRisk(query)
            ReportName.DEADLINES -> deadlines(query)
            ReportName.AML -> aml(query)
            ReportName.OVERDUE_WORK -> overdueWork(query)
            else -> buildMore(name, query)
        }

    private fun buildMore(
        name: ReportName,
        query: ReportQuery,
    ): Report =
        when (name) {
            ReportName.DEADLINES_UPCOMING -> deadlinesUpcoming(query)
            ReportName.DOCUMENTS_WAITING -> documentsWaiting(query)
            ReportName.RESPONSE_TIMES -> responseTimes(query)
            ReportName.SATISFACTION_BY_MEMBER -> satisfaction(ReportName.SATISFACTION_BY_MEMBER, query, byMember = true)
            ReportName.SATISFACTION_BY_CLIENT -> satisfaction(ReportName.SATISFACTION_BY_CLIENT, query, byMember = false)
            ReportName.HOURS_BILLED -> hoursBilled(query)
            ReportName.REPLY_TIMES -> replyTimes(query)
            // the money reports, and (never reached from build) the names it answers itself
            else -> throw IllegalArgumentException("${name.key} is built by MoneyReports")
        }

    /** AF36: time logged against time billed (billable time on invoiced jobs) per client group. */
    private fun hoursBilled(query: ReportQuery): Report {
        val rows = reports.hoursBilled(query)
        val totals =
            mapOf(
                "loggedHours" to sum(rows.map { it.loggedHours }),
                "billableHours" to sum(rows.map { it.billableHours }),
                "billedHours" to sum(rows.map { it.billedHours }),
            )
        return report(ReportName.HOURS_BILLED, query, rows, totals)
    }

    private fun report(
        name: ReportName,
        query: ReportQuery?,
        rows: List<Any>,
        totals: Map<String, String>,
    ) = Report(name, Instant.EPOCH, query?.from, query?.to, rows, totals)

    private fun wip(query: ReportQuery): Report {
        val rows = reports.wip(query)
        val totals = mapOf("openJobs" to rows.sumOf { it.openJobs }.toString(), "unbilledHours" to sum(rows.map { it.unbilledHours }))
        return report(ReportName.WIP, query, rows, totals)
    }

    private fun workload(query: ReportQuery): Report {
        val first = WeekCapacity.mondayOf(query.from)
        val weeks = generateSequence(first) { it.plusWeeks(1) }.takeWhile { !it.isAfter(query.to) }.toList()
        val jobs = reports.openJobs(query)
        val absences = reports.absences(query.firmId, first, weeks.last().plusDays(WeekCapacity.DAYS_IN_WEEK - 1))
        val capacity = reports.capacityHours(query.firmId)
        val rows =
            membersOf(query, jobs.map { it.memberId }).map { member ->
                val own = jobs.filter { it.memberId == member }
                val perDay = capacity.perDay(member, hoursPerDay)
                val hours = weeks.map { weekOf(it, own, absences.filter { a -> a.memberId == member }, perDay) }
                WorkloadLine(
                    member,
                    own.size,
                    hours.fold(BigDecimal.ZERO) { a, w -> a + w.plannedHours }.setScale(2, RoundingMode.HALF_UP),
                    hours.fold(BigDecimal.ZERO) { a, w -> a + w.capacityHours }.setScale(2, RoundingMode.HALF_UP),
                    hours.fold(BigDecimal.ZERO) { a, w -> a + w.absenceHours }.setScale(2, RoundingMode.HALF_UP),
                )
            }
        val totals =
            mapOf(
                "openJobs" to rows.sumOf { it.openJobs }.toString(),
                "plannedHours" to sum(rows.map { it.plannedHours }),
                "capacityHours" to sum(rows.map { it.capacityHours }),
            )
        return report(ReportName.WORKLOAD, query, rows, totals)
    }

    /** One member's week by the shared formula: planned from their open jobs due that week. */
    fun weekOf(
        monday: LocalDate,
        jobs: List<PlannedJob>,
        absences: List<MemberAbsence>,
        hoursOfDay: BigDecimal = hoursPerDay,
    ) = WeekCapacity.of(
        monday,
        hoursOfDay,
        absences.map { AbsenceDays(it.from, it.to) },
        jobs
            .filter { job -> job.due?.let { !it.isBefore(monday) && !it.isAfter(monday.plusDays(WeekCapacity.DAYS_IN_WEEK - 1)) } == true }
            .fold(BigDecimal.ZERO) { sum, job -> sum + WeekCapacity.hoursLeft(job.budgetHours, job.spentHours) },
    )

    private fun utilisation(query: ReportQuery): Report {
        val billable = reports.billableMinutes(query)
        val absences = reports.absences(query.firmId, query.from, query.to)
        val capacity = reports.capacityHours(query.firmId)
        val rows =
            membersOf(query, billable.keys).map { member ->
                val away = absences.filter { it.memberId == member }.map { AbsenceDays(it.from, it.to) }
                val available = WeekCapacity.available(query.from, query.to, capacity.perDay(member, hoursPerDay), away).capacityHours
                UtilisationLine(member, hours(billable[member] ?: 0), available.setScale(2, RoundingMode.HALF_UP))
            }
        val totals = mapOf("billableHours" to sum(rows.map { it.billableHours }), "availableHours" to sum(rows.map { it.availableHours }))
        return report(ReportName.UTILISATION, query, rows, totals)
    }

    private fun deadlinesAtRisk(query: ReportQuery): Report {
        val rows =
            reports.deadlinesAtRisk(query).map {
                DeadlineRiskLine(it.deadlineId, it.jobId, it.clientId, it.assigneeId, it.due, it.state, daysBetween(query.today, it.due))
            }
        val totals = rows.groupingBy { it.state }.eachCount().mapValues { it.value.toString() }
        return report(ReportName.DEADLINES_AT_RISK, null, rows, totals)
    }

    private fun deadlines(query: ReportQuery): Report {
        val rows = reports.deadlineOutcomes(query)
        val totals =
            mapOf(
                "met" to rows.sumOf { it.met }.toString(),
                "late" to rows.sumOf { it.late }.toString(),
                "missed" to rows.sumOf { it.missed }.toString(),
                "open" to rows.sumOf { it.open }.toString(),
            )
        return report(ReportName.DEADLINES, query, rows, totals)
    }

    private fun aml(query: ReportQuery): Report {
        val rows = reports.aml(query)
        return report(ReportName.AML, null, rows, mapOf("files" to rows.sumOf { it.files }.toString()))
    }

    /** Open jobs past their due date, most overdue first (no period: as of today). */
    private fun overdueWork(query: ReportQuery): Report {
        val rows = reports.jobsDue(query, null, query.today.minusDays(1)).sortedBy { it.due }
        return report(ReportName.OVERDUE_WORK, null, rows, mapOf("jobs" to rows.size.toString(), "oldestDaysOverdue" to oldest(rows)))
    }

    /** Open jobs due from today to [UPCOMING_DAYS] days ahead, soonest first. */
    private fun deadlinesUpcoming(query: ReportQuery): Report {
        val rows = reports.jobsDue(query, query.today, query.today.plusDays(UPCOMING_DAYS))
        val totals = mapOf("jobs" to rows.size.toString(), "dueThisWeek" to rows.count { it.daysLeft < DAYS_IN_WEEK }.toString())
        return report(ReportName.DEADLINES_UPCOMING, null, rows, totals)
    }

    private fun oldest(rows: List<JobDueLine>): String = (rows.minOfOrNull { it.daysLeft }?.let { -it } ?: 0).toString()

    /** Client groups with open document requests, the longest waiting first. */
    private fun documentsWaiting(query: ReportQuery): Report {
        val rows =
            reports.openRequests(query).map {
                val since = it.oldestSentAt.atZone(query.zone).toLocalDate()
                DocumentWaitLine(it.clientId, it.openRequests, since, daysBetween(since, query.today))
            }
        val totals = mapOf("clients" to rows.size.toString(), "requests" to rows.sumOf { it.openRequests }.toString())
        return report(ReportName.DOCUMENTS_WAITING, null, rows, totals)
    }

    /** Per assignee: triage items handled in the period (average and median hours from arrival to done) and still waiting. */
    private fun responseTimes(query: ReportQuery): Report {
        val rows =
            reports.responseTimes(query).map {
                ResponseTimeLine(it.memberId, it.handled, hoursOf(it.averageSeconds), hoursOf(it.medianSeconds), it.waiting)
            }
        val handled = rows.sumOf { it.handled }
        val average =
            if (handled == 0) {
                BigDecimal.ZERO
            } else {
                rows
                    .fold(BigDecimal.ZERO) { sum, line -> sum + line.averageHours * BigDecimal(line.handled) }
                    .divide(BigDecimal(handled), 2, RoundingMode.HALF_UP)
            }
        val totals =
            mapOf(
                "handled" to handled.toString(),
                "waiting" to rows.sumOf { it.waiting }.toString(),
                "averageHours" to average.toPlainString(),
            )
        return report(ReportName.RESPONSE_TIMES, query, rows, totals)
    }

    /**
     * AF26: per member and week, how many first replies they gave in the period and the median and 90th percentile of the
     * hours from the client's message to the reply. The totals are over every reply the rows count. A client message more
     * than [REPLY_LOOKBACK_DAYS] days before the period is not looked at.
     */
    private fun replyTimes(query: ReportQuery): Report {
        val since =
            query.from
                .minusDays(REPLY_LOOKBACK_DAYS)
                .atStartOfDay(query.zone)
                .toInstant()
        val read = reports.replyTimes(query, since)
        val rows =
            read.filter { it.memberId != null && it.weekStart != null }.map {
                ReplyTimeLine(it.memberId!!, it.weekStart!!, it.replies, hoursOf(it.medianSeconds ?: 0.0), hoursOf(it.p90Seconds ?: 0.0))
            }
        val whole = read.firstOrNull { it.memberId == null && it.weekStart == null }
        val totals =
            mapOf(
                "replies" to (whole?.replies ?: 0).toString(),
                "medianHours" to hoursOf(whole?.medianSeconds ?: 0.0).toPlainString(),
                "p90Hours" to hoursOf(whole?.p90Seconds ?: 0.0).toPlainString(),
            )
        return report(ReportName.REPLY_TIMES, query, rows, totals)
    }

    /**
     * AF43: what clients rated in the period (1 to 5): per member (the job's preparer or the reply's author) or per client
     * group, with the average to two places and how many ratings were good (4 or 5) and poor (1 or 2). The totals count
     * every rating the rows have; the average is over all of them.
     */
    private fun satisfaction(
        name: ReportName,
        query: ReportQuery,
        byMember: Boolean,
    ): Report {
        val sums = reports.satisfaction(query, byMember)
        val rows =
            sums.map {
                SatisfactionLine(
                    it.memberId,
                    it.clientId,
                    it.ratings,
                    averageOf(it.total, it.ratings),
                    it.positive,
                    it.negative,
                )
            }
        val ratings = sums.sumOf { it.ratings }
        val totals =
            mapOf(
                "ratings" to ratings.toString(),
                "average" to averageOf(sums.sumOf { it.total }, ratings).toPlainString(),
                "positive" to sums.sumOf { it.positive }.toString(),
                "negative" to sums.sumOf { it.negative }.toString(),
            )
        return report(name, query, rows, totals)
    }

    private fun averageOf(
        total: Int,
        count: Int,
    ): BigDecimal = if (count == 0) BigDecimal.ZERO.setScale(2) else BigDecimal(total).divide(BigDecimal(count), 2, RoundingMode.HALF_UP)

    private fun hoursOf(seconds: Double): BigDecimal = BigDecimal.valueOf(seconds).divide(SECONDS_PER_HOUR, 2, RoundingMode.HALF_UP)

    /** The member asked for, else the firm's active members and everyone the rows name. */
    private fun membersOf(
        query: ReportQuery,
        named: Collection<String>,
    ): List<String> = query.member?.let { listOf(it) } ?: (reports.activeMembers(query.firmId) + named).distinct().sorted()

    private fun sum(values: List<BigDecimal>): String =
        values.fold(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP).toPlainString()

    private fun hours(minutes: Long): BigDecimal = BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)

    private fun daysBetween(
        today: LocalDate,
        due: LocalDate,
    ): Int = ChronoUnit.DAYS.between(today, due).toInt()

    private companion object {
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
        val SECONDS_PER_HOUR: BigDecimal = BigDecimal.valueOf(3600)

        /** "Deadlines in the next 30 days" (a product default, not a tax rule). */
        const val UPCOMING_DAYS = 30L
        const val DAYS_IN_WEEK = 7

        /** How far before the period a client message still counts as asked (a product default). */
        const val REPLY_LOOKBACK_DAYS = 90L
    }
}
