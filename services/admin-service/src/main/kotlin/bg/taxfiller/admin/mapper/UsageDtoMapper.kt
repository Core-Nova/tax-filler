package bg.taxfiller.admin.mapper

import bg.taxfiller.admin.dto.FunnelStepDto
import bg.taxfiller.admin.dto.UsageDailyDto
import bg.taxfiller.admin.dto.UsageDayDto
import bg.taxfiller.admin.dto.UsageFunnelDto
import bg.taxfiller.admin.dto.UsageSummaryDto
import bg.taxfiller.admin.model.DailyUsage
import bg.taxfiller.admin.model.FunnelStep
import bg.taxfiller.admin.model.UsageSummary
import bg.taxfiller.admin.model.UsageTotals

class UsageDtoMapper {
    fun toDto(summary: UsageSummary) = UsageSummaryDto(summary.periods.mapValues { metrics(it.value) })

    fun toDto(days: List<DailyUsage>) = UsageDailyDto(days.map { UsageDayDto(it.day.toString(), metrics(it.totals)) })

    fun funnelToDto(steps: List<FunnelStep>) = UsageFunnelDto(steps.map { FunnelStepDto(it.metric.key, it.count) })

    private fun metrics(totals: UsageTotals): Map<String, Long> = totals.entries.associate { it.key.key to it.value }
}
