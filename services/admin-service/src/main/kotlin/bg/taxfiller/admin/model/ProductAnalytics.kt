package bg.taxfiller.admin.model

import java.time.Instant

/** Whether the Usage screen's product analytics (OP03, Umami) could be read; its key is the API value. */
enum class AnalyticsStatus(
    val key: String,
) {
    /** Read: the periods hold numbers. */
    AVAILABLE("available"),

    /** Not configured (no Umami address or website) or the flag `ops.product_analytics` is off: nothing was asked. */
    OFF("off"),

    /** Configured and on, but Umami did not answer or answered something unexpected. */
    UNAVAILABLE("unavailable"),
}

/** Page views of one route template; a template never holds an id, a number, an address or a query string. */
data class RouteViews(
    val route: String,
    val views: Long,
)

/** Aggregates of one period: counts only, never a person, session or address. */
data class PeriodAnalytics(
    val pageviews: Long,
    val visitors: Long,
    val topRoutes: List<RouteViews>,
)

/** The numbers Umami gives for a window, before the route templates are checked. */
data class AnalyticsTotals(
    val pageviews: Long,
    val visitors: Long,
)

/** The product analytics of the summary periods (`today`, `7d`, `30d`), empty unless [status] is AVAILABLE. */
data class UsageAnalytics(
    val status: AnalyticsStatus,
    val periods: Map<String, PeriodAnalytics> = emptyMap(),
) {
    companion object {
        val OFF = UsageAnalytics(AnalyticsStatus.OFF)
        val UNAVAILABLE = UsageAnalytics(AnalyticsStatus.UNAVAILABLE)
    }
}

/** The analytics source did not answer, refused or answered outside the expected shape; [reason] holds no data. */
class AnalyticsUnavailableException(
    val reason: String,
    cause: Throwable? = null,
) : RuntimeException(reason, cause)

/**
 * Where page-view aggregates come from (OP03: the self-hosted Umami, `client/UmamiAnalyticsClient`). Reads only
 * aggregates of the one configured website; throws [AnalyticsUnavailableException] when it cannot.
 */
interface ProductAnalyticsSource {
    /** False when the address or the website id is not configured: then nothing is ever asked. */
    val configured: Boolean

    fun totals(
        from: Instant,
        to: Instant,
    ): AnalyticsTotals

    /** Page views per path as Umami stores them, most viewed first (unchecked: the service filters them). */
    fun pathViews(
        from: Instant,
        to: Instant,
    ): List<RouteViews>
}
