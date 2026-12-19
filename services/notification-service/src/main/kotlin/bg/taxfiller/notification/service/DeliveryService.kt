package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.ProviderFailureException
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.ChannelRequest
import bg.taxfiller.notification.model.ChannelVerdict
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeliveryOutcome
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.repository.DeliveryUpdate
import bg.taxfiller.notification.service.channel.ChannelAdapter
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant

/** How often and how long a failed delivery is retried, and how many are taken per run. */
data class RetryPolicy(
    val maxAttempts: Int = 5,
    val firstDelay: Duration = Duration.ofSeconds(30),
    val maxDelay: Duration = Duration.ofHours(1),
    val batch: Int = 50,
    val staleAfter: Duration = Duration.ofMinutes(10),
) {
    /** 30 s, 1 min, 2 min, ... capped at [maxDelay]. */
    fun delayAfter(attempts: Int): Duration {
        val doubled = firstDelay.multipliedBy(1L shl (attempts - 1).coerceIn(0, MAX_SHIFT))
        return if (doubled > maxDelay) maxDelay else doubled
    }

    private companion object {
        const val MAX_SHIFT = 16
    }
}

/**
 * Sends the deliveries that are due: checks the preference again (it may have changed while waiting), holds an
 * interrupting channel inside quiet hours, renders the notice from the catalogue and hands it to the channel's
 * adapter. A retryable provider failure is retried with backoff up to [RetryPolicy.maxAttempts], then the record is `dead`
 * (dead letter); a permanent one is `failed` at once.
 * Records and logs keep ids and codes only.
 */
class DeliveryService(
    private val context: NoticeContext,
    adapters: List<ChannelAdapter>,
    private val renderer: NoticeRenderer,
    private val policy: RetryPolicy,
    private val mapper: NoticeMapper,
) {
    private val log = LoggerFactory.getLogger(DeliveryService::class.java)
    private val byChannel = adapters.associateBy { it.channel }

    /** Delivers one batch of due records; returns how many were taken. */
    fun runDue(): Int {
        val now = context.clock.instant()
        val due = context.deliveries.claimDue(now, now.minus(policy.staleAfter), policy.batch)
        due.forEach { deliver(mapper.toModel(it)) }
        return due.size
    }

    private fun deliver(delivery: Delivery) {
        val catalogue = context.catalogue.catalogue()
        val entry = catalogue.find(delivery.eventKey) ?: return finish(delivery, DeliveryOutcome.Skipped("unknown_key"))
        val preferences = context.preferences.of(delivery.accountId)
        val now = context.clock.instant()
        val scope = context.scopes.of(delivery.accountId, delivery.firmId, now)
        val verdict = context.policy.verdict(ChannelRequest(entry, delivery.channel, delivery.refs), preferences, scope, now)
        if (verdict is ChannelVerdict.Block) return finish(delivery, DeliveryOutcome.Skipped(verdict.code))
        val allowedAt = NoticeRequestService.dueAt(delivery.channel, preferences, now)
        if (allowedAt > now) {
            context.deliveries.update(delivery.id, DeliveryUpdate(DeliveryStatus.SCHEDULED.code, allowedAt, null, QUIET, false), now)
            log.info("delivery held for quiet hours id={} channel={}", delivery.id, delivery.channel.code)
            return
        }
        val adapter = byChannel[delivery.channel] ?: return finish(delivery, DeliveryOutcome.Skipped("no_adapter"))
        // AF21: the firm goes with the notice so a text's cost is recorded for it (none for a person's own notice)
        val firm = delivery.firmId.takeUnless { it == NoticeCommand.NO_FIRM }
        val notice = renderer.render(catalogue, entry, preferences.locale, delivery.refs).copy(firmId = firm)
        val outcome =
            try {
                adapter.deliver(delivery.accountId, notice)
            } catch (e: ProviderFailureException) {
                DeliveryOutcome.Failed(e.code.take(MAX_CODE), e.retryable)
            } catch (e: Exception) {
                DeliveryOutcome.Failed(e.javaClass.simpleName.take(MAX_CODE))
            }
        finish(delivery, outcome, preferences)
    }

    private fun finish(
        delivery: Delivery,
        outcome: DeliveryOutcome,
        preferences: AccountPreferences? = null,
    ) {
        val now = context.clock.instant()
        val update =
            when (outcome) {
                is DeliveryOutcome.Sent -> DeliveryUpdate(DeliveryStatus.SENT.code, null, outcome.providerId?.take(MAX_CODE), null, true)
                is DeliveryOutcome.Skipped -> DeliveryUpdate(DeliveryStatus.SKIPPED.code, null, null, outcome.code, false)
                is DeliveryOutcome.Failed -> retryOrFail(delivery, outcome, preferences, now)
            }
        context.deliveries.update(delivery.id, update, now)
        val status = DeliveryStatus.fromCode(update.status)
        context.metrics.delivered(delivery.channel, status)
        log.info("delivery id={} channel={} status={} code={}", delivery.id, delivery.channel.code, status.code, update.failure)
    }

    private fun retryOrFail(
        delivery: Delivery,
        outcome: DeliveryOutcome.Failed,
        preferences: AccountPreferences?,
        now: Instant,
    ): DeliveryUpdate {
        val attempts = delivery.attempts + 1
        if (!outcome.retryable) return DeliveryUpdate(DeliveryStatus.FAILED.code, null, null, outcome.code, true)
        if (attempts >= policy.maxAttempts) return DeliveryUpdate(DeliveryStatus.DEAD.code, null, null, outcome.code, true)
        val next = now.plus(policy.delayAfter(attempts))
        val due = preferences?.let { NoticeRequestService.dueAt(delivery.channel, it, next) } ?: next
        return DeliveryUpdate(DeliveryStatus.RETRYING.code, due, null, outcome.code, true)
    }

    private companion object {
        const val QUIET = "quiet_hours"
        const val MAX_CODE = 128
    }
}
