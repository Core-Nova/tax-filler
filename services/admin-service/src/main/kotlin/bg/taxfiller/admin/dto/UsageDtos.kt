package bg.taxfiller.admin.dto

/** `GET /v1/usage/summary`: totals per metric for `today`, `7d`, `30d`. */
data class UsageSummaryDto(
    val periods: Map<String, Map<String, Long>>,
)

data class UsageDayDto(
    val day: String,
    val metrics: Map<String, Long>,
)

/** `GET /v1/usage/daily`: every day of the range, in order. */
data class UsageDailyDto(
    val days: List<UsageDayDto>,
)

data class FunnelStepDto(
    val step: String,
    val count: Long,
)

/** `GET /v1/usage/funnel`: the six steps in order. */
data class UsageFunnelDto(
    val steps: List<FunnelStepDto>,
)
