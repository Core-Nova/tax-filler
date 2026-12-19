package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.PhoneHasher
import bg.taxfiller.notification.model.TextCostRecorder
import bg.taxfiller.notification.model.TextCostSummary
import bg.taxfiller.notification.model.TextUsage
import bg.taxfiller.notification.repository.TextCostEntity
import bg.taxfiller.notification.repository.TextCostRepository
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.notification.repository.TextStopRepository
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID

/** What decides whether a text may go (AF21): the two flags, the person's Viber opt-in and the stop list. */
class TextGate(
    private val flags: FeatureFlags,
    private val preferences: TextPreferenceRepository,
    private val stops: TextStopRepository,
    private val hasher: PhoneHasher,
) {
    fun smsOn(): Boolean = flags.enabled(FeatureFlags.SMS, null)

    fun viberOn(): Boolean = flags.enabled(FeatureFlags.VIBER, null)

    fun viberOptedIn(accountId: UUID): Boolean = preferences.viberOptIn(accountId)

    /** True when the number asked to stop. Without a hash key no stop can have been recorded (the webhook refuses). */
    fun stopped(phone: String): Boolean = hasher.available && stops.isStopped(hasher.hash(phone))
}

/** The price of one part per channel and the currency, from configuration (`NOTIFICATION_TEXT_PRICE_*`, `..._CURRENCY`). */
data class TextPrices(
    val sms: BigDecimal,
    val viber: BigDecimal,
    val currency: String,
) {
    fun of(channel: Channel): BigDecimal = if (channel == Channel.VIBER) viber else sms
}

/**
 * Message costs per firm (AF21): one entry per text sent, with the channel it went by, its parts, the configured price
 * and currency, and the firm the notice belongs to (none for a person's own message). Never an account, a number or a
 * text. A firm's partners read the monthly sums (`firm.manage`, behind `firm.notifications`).
 */
class TextCostService(
    private val costs: TextCostRepository,
    private val prices: TextPrices,
    private val flags: FeatureFlags,
    private val clock: Clock,
) : TextCostRecorder {
    private val log = LoggerFactory.getLogger(TextCostService::class.java)

    override fun record(
        firmId: UUID?,
        usage: TextUsage,
    ) {
        val unit = prices.of(usage.channel)
        val amount = unit.multiply(BigDecimal(usage.segments)).setScale(SCALE, RoundingMode.HALF_UP)
        costs.insert(
            TextCostEntity(UUID.randomUUID(), firmId, usage.channel, usage.segments, unit, amount, prices.currency, clock.instant()),
        )
        log.info("text cost recorded channel={} segments={}", usage.channel.code, usage.segments)
    }

    /** The sums of [firmId] for [month] (Europe/Sofia; the current month when null); 404 while the firm's flag is off. */
    fun summary(
        firmId: UUID,
        month: YearMonth?,
    ): TextCostSummary {
        if (!flags.enabled(FeatureFlags.NOTIFICATIONS, firmId.toString())) throw NotFoundException()
        val chosen = month ?: YearMonth.now(clock.withZone(SOFIA))
        val from = chosen.atDay(1).atStartOfDay(SOFIA).toInstant()
        val until =
            chosen
                .plusMonths(1)
                .atDay(1)
                .atStartOfDay(SOFIA)
                .toInstant()
        val lines = costs.summary(firmId, from, until).map { it.copy(amount = it.amount.setScale(SCALE, RoundingMode.HALF_UP)) }
        return TextCostSummary(chosen.toString(), from, until, lines)
    }

    private companion object {
        const val SCALE = 4
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
