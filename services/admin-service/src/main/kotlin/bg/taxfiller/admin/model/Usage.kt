package bg.taxfiller.admin.model

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The counters of contracts/events/usage.md, with the key they have in the table and in the API. */
enum class UsageMetric(
    val key: String,
    val hasTaxYear: Boolean,
) {
    SIGNUPS("signups", false),
    VERIFIED("verified", false),
    CASES_STARTED("cases_started", true),
    FIRST_ANSWERS("first_answers", true),
    DOCUMENTS_STARTED("documents_started", true),
    REVIEW_OPENED("review_opened", true),
    PREPARED("prepared", true),
    SCANS_READ("scans_read", false),
    SCANS_NEEDS_REVIEW("scans_needs_review", false),
    SCANS_FAILED("scans_failed", false),
    PROPOSALS_CONFIRMED("proposals_confirmed", true),
    FIELDS_CONFIRMED("fields_confirmed", true),
    FIELDS_CORRECTED("fields_corrected", true),
    EMAILS_SENT("emails_sent", false),
    EMAILS_FAILED("emails_failed", false),
    ;

    companion object {
        /** The six steps of the funnel, in order. */
        val FUNNEL = listOf(SIGNUPS, VERIFIED, FIRST_ANSWERS, DOCUMENTS_STARTED, REVIEW_OPENED, PREPARED)

        fun ofKey(key: String): UsageMetric? = entries.firstOrNull { it.key == key }
    }
}

/** [amount] added to [metric]; [taxYear] only for metrics that have one. */
data class UsageCount(
    val metric: UsageMetric,
    val taxYear: Int?,
    val amount: Long = 1,
)

/** What one event means for the counters. Carries the event id for de-duplication and nothing else of the payload. */
data class UsageEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val counts: List<UsageCount>,
)

/** An inclusive range of calendar days (Europe/Sofia), at most [MAX_DAYS] long. */
data class UsageRange(
    val from: LocalDate,
    val to: LocalDate,
    val taxYear: Int?,
) {
    companion object {
        const val MAX_DAYS = 366L
    }
}

/** Totals per metric; every metric is present, zero when nothing was counted. */
typealias UsageTotals = Map<UsageMetric, Long>

data class DailyUsage(
    val day: LocalDate,
    val totals: UsageTotals,
)

data class FunnelStep(
    val metric: UsageMetric,
    val count: Long,
)

/** Totals of the periods the Overview screen shows, keyed `today`, `7d`, `30d`, and the product analytics (OP03). */
data class UsageSummary(
    val periods: Map<String, UsageTotals>,
    val analytics: UsageAnalytics = UsageAnalytics.OFF,
)
