package bg.taxfiller.admin.service

import bg.taxfiller.admin.entity.DailyTotalEntity
import bg.taxfiller.admin.model.DailyUsage
import bg.taxfiller.admin.model.FunnelStep
import bg.taxfiller.admin.model.UsageMetric
import bg.taxfiller.admin.model.UsageRange
import bg.taxfiller.admin.model.UsageSummary
import bg.taxfiller.admin.model.UsageTotals
import bg.taxfiller.admin.repository.UsageCounterReader
import bg.taxfiller.security.Principal
import java.time.Clock
import java.time.LocalDate

/** Reads the counters for the admin panel. Every call checks the role itself. */
class UsageQueryService(
    private val gate: UsageRequestGate,
    private val counters: UsageCounterReader,
    private val clock: Clock,
) {
    /** Totals of today, the last 7 and the last 30 days (today included), in Europe/Sofia days. */
    fun summary(principal: Principal): UsageSummary {
        gate.requireAnalyst(principal)
        val today = LocalDate.now(clock.withZone(UsageRecorder.SOFIA))
        val periods = linkedMapOf("today" to 1L, "7d" to 7L, "30d" to 30L)
        return UsageSummary(periods.mapValues { (_, days) -> total(counters.between(today.minusDays(days - 1), today, null)) })
    }

    fun daily(
        principal: Principal,
        from: String?,
        to: String?,
        taxYear: String?,
    ): List<DailyUsage> {
        gate.requireAnalyst(principal)
        return perDay(gate.range(from, to, taxYear))
    }

    fun funnel(
        principal: Principal,
        from: String?,
        to: String?,
        taxYear: String?,
    ): List<FunnelStep> {
        gate.requireAnalyst(principal)
        val range = gate.range(from, to, taxYear)
        val totals = total(counters.between(range.from, range.to, range.taxYear))
        return UsageMetric.FUNNEL.map { FunnelStep(it, totals.getValue(it)) }
    }

    private fun perDay(range: UsageRange): List<DailyUsage> {
        val byDay = counters.between(range.from, range.to, range.taxYear).groupBy { it.day }
        return generateSequence(range.from) { it.plusDays(1) }
            .takeWhile { !it.isAfter(range.to) }
            .map { day -> DailyUsage(day, total(byDay[day].orEmpty())) }
            .toList()
    }

    private fun total(rows: List<DailyTotalEntity>): UsageTotals {
        val sums = rows.groupBy { it.metric }.mapValues { (_, list) -> list.sumOf { it.count } }
        return UsageMetric.entries.associateWith { sums[it.key] ?: 0L }
    }
}
