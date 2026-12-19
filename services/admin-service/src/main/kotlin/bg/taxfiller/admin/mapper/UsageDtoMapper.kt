package bg.taxfiller.admin.mapper

import bg.taxfiller.admin.dto.FunnelStepDto
import bg.taxfiller.admin.dto.PeriodAnalyticsDto
import bg.taxfiller.admin.dto.RouteViewsDto
import bg.taxfiller.admin.dto.UsageAnalyticsDto
import bg.taxfiller.admin.dto.UsageDailyDto
import bg.taxfiller.admin.dto.UsageDayDto
import bg.taxfiller.admin.dto.UsageFunnelDto
import bg.taxfiller.admin.dto.UsageSummaryDto
import bg.taxfiller.admin.model.DailyUsage
import bg.taxfiller.admin.model.FunnelStep
import bg.taxfiller.admin.model.UsageAnalytics
import bg.taxfiller.admin.model.UsageSummary
import bg.taxfiller.admin.model.UsageTotals

class UsageDtoMapper {
    fun toDto(summary: UsageSummary) = UsageSummaryDto(summary.periods.mapValues { metrics(it.value) }, toDto(summary.analytics))

    fun toDto(analytics: UsageAnalytics) =
        UsageAnalyticsDto(
            analytics.status.key,
            analytics.periods.mapValues { (_, p) ->
                PeriodAnalyticsDto(p.pageviews, p.visitors, p.topRoutes.map { RouteViewsDto(it.route, it.views) })
            },
        )

    fun toDto(days: List<DailyUsage>) = UsageDailyDto(days.map { UsageDayDto(it.day.toString(), metrics(it.totals)) })

    fun funnelToDto(steps: List<FunnelStep>) = UsageFunnelDto(steps.map { FunnelStepDto(it.metric.key, it.count) })

    private fun metrics(totals: UsageTotals): Map<String, Long> = totals.entries.associate { it.key.key to it.value }
}
