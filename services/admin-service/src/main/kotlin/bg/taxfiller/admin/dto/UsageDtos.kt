package bg.taxfiller.admin.dto

/** `GET /v1/usage/summary`: totals per metric for `today`, `7d`, `30d`, and the product analytics (OP03). */
data class UsageSummaryDto(
    val periods: Map<String, Map<String, Long>>,
    val analytics: UsageAnalyticsDto,
)

data class RouteViewsDto(
    val route: String,
    val views: Long,
)

data class PeriodAnalyticsDto(
    val pageviews: Long,
    val visitors: Long,
    val topRoutes: List<RouteViewsDto>,
)

/** `status` is `available`, `off` or `unavailable`; `periods` (keys as above) is empty unless available. Aggregates only. */
data class UsageAnalyticsDto(
    val status: String,
    val periods: Map<String, PeriodAnalyticsDto>,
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
