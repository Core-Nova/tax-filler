package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeRefusal
import org.slf4j.LoggerFactory
import java.time.Instant
import java.util.UUID

/**
 * Turns one `notify.requested` command into delivery records: the key must be in the catalogue (else refused and
 * counted, never sent), each recipient gets one record per channel their preferences leave on, and channels that
 * interrupt (push, SMS, Viber) wait for the end of their quiet hours. Idempotent by (command, account, channel).
 */
class NoticeRequestService(
    private val context: NoticeContext,
    private val flags: FeatureFlags,
    private val mapper: NoticeMapper,
) {
    private val log = LoggerFactory.getLogger(NoticeRequestService::class.java)

    /** Returns how many delivery records were made (0 for a refused or repeated command). */
    fun handle(command: NoticeCommand): Int {
        val entry = context.catalogue.catalogue().find(command.eventKey) ?: return refuse(NoticeRefusal.UNKNOWN_KEY, command)
        if (!flags.enabled(FeatureFlags.NOTIFICATIONS, command.firmId.toString())) return refuse(NoticeRefusal.FLAG_OFF, command)
        if (command.refs.size > MAX_REFS || !command.refs.all { (k, v) -> REF_NAME.matches(k) && REF_VALUE.matches(v) }) {
            return refuse(NoticeRefusal.INVALID_REFS, command)
        }
        val now = context.clock.instant()
        var created = 0
        command.recipientIds.distinct().take(MAX_RECIPIENTS).forEach { raw ->
            val accountId = runCatching { UUID.fromString(raw) }.getOrNull()
            if (accountId == null) {
                context.metrics.refused(NoticeRefusal.INVALID_RECIPIENT)
            } else {
                created += plan(entry, command, context.preferences.of(accountId), now)
            }
        }
        log.info("notice planned eventId={} key={} deliveries={}", command.eventId, entry.key, created)
        return created
    }

    private fun plan(
        entry: CatalogueEntry,
        command: NoticeCommand,
        preferences: AccountPreferences,
        now: Instant,
    ): Int =
        entry.defaults.keys.filter { preferences.enabled(entry, it) }.count { channel ->
            val delivery =
                Delivery(
                    id = UUID.randomUUID(),
                    eventId = command.eventId,
                    firmId = command.firmId,
                    accountId = preferences.accountId,
                    eventKey = entry.key,
                    channel = channel,
                    status = DeliveryStatus.SCHEDULED,
                    attempts = 0,
                    refs = command.refs,
                    dueAt = dueAt(channel, preferences, now),
                    readAt = null,
                    createdAt = now,
                )
            context.deliveries.insertIfAbsent(mapper.toEntity(delivery))
        }

    private fun refuse(
        reason: NoticeRefusal,
        command: NoticeCommand,
    ): Int {
        context.metrics.refused(reason)
        // the key is a code; anything that does not look like one is not written to the log
        val key = command.eventKey.takeIf { KEY.matches(it) } ?: "?"
        log.warn("notice refused eventId={} key={} reason={}", command.eventId, key, reason.code)
        return 0
    }

    companion object {
        const val MAX_RECIPIENTS = 500
        const val MAX_REFS = 10
        val REF_NAME = Regex("^[a-z][A-Za-z0-9]{0,39}$")

        /** Ids and record references (`work:job:<uuid>`): letters, digits, `:`, `_` and `-` only. */
        val REF_VALUE = Regex("^[A-Za-z0-9:_-]{1,100}$")
        private val KEY = Regex("^[a-z][a-z0-9_.]{0,79}$")

        /** Interrupting channels wait for the end of quiet hours; e-mail and in-app go at once. */
        fun dueAt(
            channel: Channel,
            preferences: AccountPreferences,
            now: Instant,
        ): Instant = if (channel.interrupts) preferences.quietHours?.nextAllowed(now) ?: now else now
    }
}
