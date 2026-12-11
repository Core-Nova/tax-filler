package bg.taxfiller.insights.service

import bg.taxfiller.common.AbsenceDays
import bg.taxfiller.common.Money
import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.insights.model.AgingLine
import bg.taxfiller.insights.model.DeadlineRiskLine
import bg.taxfiller.insights.model.MemberAbsence
import bg.taxfiller.insights.model.PlannedJob
import bg.taxfiller.insights.model.Report
import bg.taxfiller.insights.model.ReportName
import bg.taxfiller.insights.model.ReportQuery
import bg.taxfiller.insights.model.UtilisationLine
import bg.taxfiller.insights.model.WorkloadLine
import bg.taxfiller.insights.repository.ReportRepository
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Builds each report from the read models, inside the caller's firm transaction. Hours are decimals with two places;
 * money is summed per currency only ([Money] refuses to mix BGN and EUR), so totals are keyed `amount.<currency>`.
 * Capacity (workload, utilisation) is libs/common's [WeekCapacity], the formula work-service's `/v1/capacity` uses.
 */
class ReportBuilder(
    private val reports: ReportRepository,
    private val hoursPerDay: BigDecimal,
) {
    fun build(
        name: ReportName,
        query: ReportQuery,
    ): Report =
        when (name) {
            ReportName.WIP -> wip(query)
            ReportName.WORKLOAD -> workload(query)
            ReportName.AGING -> aging(query)
            ReportName.UTILISATION -> utilisation(query)
            ReportName.DEADLINES_AT_RISK -> deadlinesAtRisk(query)
            ReportName.DEADLINES -> deadlines(query)
            ReportName.REVENUE -> revenue(query)
            ReportName.AML -> aml(query)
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
        val rows =
            membersOf(query, jobs.map { it.memberId }).map { member ->
                val own = jobs.filter { it.memberId == member }
                val hours = weeks.map { weekOf(it, own, absences.filter { a -> a.memberId == member }) }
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
    ) = WeekCapacity.of(
        monday,
        hoursPerDay,
        absences.map { AbsenceDays(it.from, it.to) },
        jobs
            .filter { job -> job.due?.let { !it.isBefore(monday) && !it.isAfter(monday.plusDays(WeekCapacity.DAYS_IN_WEEK - 1)) } == true }
            .fold(BigDecimal.ZERO) { sum, job -> sum + WeekCapacity.hoursLeft(job.budgetHours, job.spentHours) },
    )

    private fun aging(query: ReportQuery): Report {
        val rows =
            reports
                .openInvoices(query)
                .groupBy { Triple(it.clientId, bucketOf(it.daysOverdue), it.amount.currency) }
                .map { (key, invoices) ->
                    AgingLine(key.first, key.second, invoices.size, invoices.map { it.amount }.reduce(Money::plus).rounded())
                }.sortedWith(compareBy({ it.clientId }, { BUCKETS.indexOf(it.bucket) }, { it.amount.currency }))
        val totals =
            mapOf("invoices" to rows.sumOf { it.invoices }.toString()) +
                moneyTotals(rows.map { it.amount })
        return report(ReportName.AGING, query, rows, totals)
    }

    private fun utilisation(query: ReportQuery): Report {
        val billable = reports.billableMinutes(query)
        val absences = reports.absences(query.firmId, query.from, query.to)
        val rows =
            membersOf(query, billable.keys).map { member ->
                val away = absences.filter { it.memberId == member }.map { AbsenceDays(it.from, it.to) }
                val available = WeekCapacity.available(query.from, query.to, hoursPerDay, away).capacityHours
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

    private fun revenue(query: ReportQuery): Report {
        val rows =
            reports
                .revenue(
                    query,
                ).map { it.copy(issued = it.issued.rounded(), paid = it.paid.rounded(), unpaid = it.unpaid.rounded()) }
        return report(ReportName.REVENUE, query, rows, moneyTotals(rows.map { it.issued }))
    }

    private fun aml(query: ReportQuery): Report {
        val rows = reports.aml(query)
        return report(ReportName.AML, null, rows, mapOf("files" to rows.sumOf { it.files }.toString()))
    }

    /** The member asked for, else the firm's active members and everyone the rows name. */
    private fun membersOf(
        query: ReportQuery,
        named: Collection<String>,
    ): List<String> = query.member?.let { listOf(it) } ?: (reports.activeMembers(query.firmId) + named).distinct().sorted()

    private fun moneyTotals(amounts: List<Money>): Map<String, String> =
        amounts
            .groupBy { it.currency }
            .mapKeys { "amount.${it.key.name}" }
            .mapValues { (_, list) ->
                list
                    .reduce(Money::plus)
                    .rounded()
                    .amount
                    .toPlainString()
            }

    private fun sum(values: List<BigDecimal>): String =
        values.fold(BigDecimal.ZERO, BigDecimal::add).setScale(2, RoundingMode.HALF_UP).toPlainString()

    private fun hours(minutes: Long): BigDecimal = BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.HALF_UP)

    private fun daysBetween(
        today: LocalDate,
        due: LocalDate,
    ): Int = ChronoUnit.DAYS.between(today, due).toInt()

    private fun bucketOf(days: Int): String =
        when {
            days <= 0 -> BUCKETS[0]
            days <= DAYS_30 -> BUCKETS[1]
            days <= DAYS_60 -> BUCKETS[2]
            days <= DAYS_90 -> BUCKETS[3]
            else -> BUCKETS[4]
        }

    private companion object {
        const val DAYS_30 = 30
        const val DAYS_60 = 60
        const val DAYS_90 = 90
        val BUCKETS = listOf("current", "d1_30", "d31_60", "d61_90", "d90_plus")
        val MINUTES_PER_HOUR: BigDecimal = BigDecimal.valueOf(60)
    }
}
