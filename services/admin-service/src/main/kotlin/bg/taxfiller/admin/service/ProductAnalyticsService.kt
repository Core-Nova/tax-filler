package bg.taxfiller.admin.service

import bg.taxfiller.admin.model.AnalyticsStatus
import bg.taxfiller.admin.model.AnalyticsUnavailableException
import bg.taxfiller.admin.model.PeriodAnalytics
import bg.taxfiller.admin.model.ProductAnalyticsSource
import bg.taxfiller.admin.model.UsageAnalytics
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/**
 * Product analytics for the Usage screen (OP03): page views, visitors and the top route templates of today, 7 and
 * 30 days (Europe/Sofia days, like the counters). Nothing is asked unless the source is configured AND the flag
 * `ops.product_analytics` is on; an outage gives UNAVAILABLE and never fails the summary. Results are kept for
 * [CACHE_FOR] so the Overview and Usage screens do not each call Umami. Aggregates only: no user, session or address.
 */
class ProductAnalyticsService(
    private val source: ProductAnalyticsSource,
    private val flags: AnalyticsFlags,
    private val routes: RouteTemplateFilter,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ProductAnalyticsService::class.java)

    @Volatile private var cached: Pair<Instant, UsageAnalytics>? = null

    fun summary(): UsageAnalytics {
        if (!source.configured || !flags.productAnalyticsOn()) return UsageAnalytics.OFF
        val now = clock.instant()
        cached?.let { (at, value) -> if (Duration.between(at, now) < CACHE_FOR) return value }
        val result = read(now)
        cached = now to result
        return result
    }

    private fun read(now: Instant): UsageAnalytics =
        try {
            UsageAnalytics(
                AnalyticsStatus.AVAILABLE,
                PERIODS.mapValues { (_, days) -> period(start(now, days), now) },
            )
        } catch (e: AnalyticsUnavailableException) {
            // the reason is a fixed text or a status code, never a response body
            log.warn("product analytics source unavailable: {}", e.reason)
            UsageAnalytics.UNAVAILABLE
        }

    private fun period(
        from: Instant,
        to: Instant,
    ): PeriodAnalytics {
        val totals = source.totals(from, to)
        return PeriodAnalytics(totals.pageviews, totals.visitors, routes.topRoutes(source.pathViews(from, to)))
    }

    /** The start of the Sofia day [days] - 1 days before today. */
    private fun start(
        now: Instant,
        days: Long,
    ): Instant =
        LocalDate
            .ofInstant(now, UsageRecorder.SOFIA)
            .minusDays(days - 1)
            .atStartOfDay(UsageRecorder.SOFIA)
            .toInstant()

    companion object {
        val CACHE_FOR: Duration = Duration.ofSeconds(60)

        /** The same keys as the counters' summary. */
        val PERIODS = linkedMapOf("today" to 1L, "7d" to 7L, "30d" to 30L)
    }
}
