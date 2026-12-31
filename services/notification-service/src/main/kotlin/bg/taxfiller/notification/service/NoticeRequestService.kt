package bg.taxfiller.notification.service

import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelRequest
import bg.taxfiller.notification.model.ChannelVerdict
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
 * counted, never sent), each recipient gets one record per channel their preferences, the firm's defaults, mutes and
 * "urgent only" leave on (AF20), and channels that interrupt (push, SMS, Viber) wait for the end of their quiet hours.
 * Non-urgent e-mail of an account with a daily digest is held for it. Idempotent by (command, account, channel).
 * An `always` key (V48) is sent whatever the firm's flag says. The key's audience is enforced by [audience] (V27) before anything is planned.
 */
class NoticeRequestService(
    private val context: NoticeContext,
    private val flags: FeatureFlags,
    private val mapper: NoticeMapper,
    private val audience: AudienceGuard,
) {
    private val log = LoggerFactory.getLogger(NoticeRequestService::class.java)

    /** Returns how many delivery records were made (0 for a refused or repeated command). */
    fun handle(command: NoticeCommand): Int {
        val entry = context.catalogue.catalogue().find(command.eventKey) ?: return refuse(NoticeRefusal.UNKNOWN_KEY, command)
        if ((entry.audience == Audience.ACCOUNT) != command.isAccountEvent) return refuse(NoticeRefusal.WRONG_AUDIENCE, command)
        if (!entry.always && !switchedOn(command)) return refuse(NoticeRefusal.FLAG_OFF, command)
        audience.refusal(entry, command)?.let { return refuse(it, command) }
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

    /** The firm's flag for a firm command; the flag of the account events (no targeting key) for a person's own notice. */
    private fun switchedOn(command: NoticeCommand): Boolean =
        if (command.isAccountEvent) {
            flags.enabled(FeatureFlags.ACCOUNT_EVENTS, null)
        } else {
            flags.enabled(FeatureFlags.NOTIFICATIONS, command.firmId.toString())
        }

    private fun plan(
        entry: CatalogueEntry,
        command: NoticeCommand,
        preferences: AccountPreferences,
        now: Instant,
    ): Int {
        val scope = context.scopes.of(preferences.accountId, command.firmId, now)
        val digest = flags.enabled(FeatureFlags.DIGEST, null)
        val planned = Planned(entry, command, preferences, now)
        val open =
            entry.defaults.keys.filter { channel ->
                val verdict = context.policy.verdict(ChannelRequest(entry, channel, command.refs), preferences, scope, now)
                if (verdict is ChannelVerdict.Block) {
                    log.debug(
                        "channel left out eventId={} key={} channel={} reason={}",
                        command.eventId,
                        entry.key,
                        channel.code,
                        verdict.code,
                    )
                }
                verdict !is ChannelVerdict.Block
            }
        return textRouted(open).count { channel ->
            val held = digest && context.policy.holdsForDigest(entry, channel, preferences)
            context.deliveries.insertIfAbsent(mapper.toEntity(delivery(planned, channel, held)))
        }
    }

    /**
     * AF21: one text per notice. When both SMS and Viber are open, only the Viber delivery is made: it goes by Viber when
     * the person opted in (and the flag is on) and falls back to SMS otherwise, so the person never gets the text twice.
     */
    private fun textRouted(open: List<Channel>): List<Channel> =
        if (Channel.VIBER in open && Channel.SMS in open) open - Channel.SMS else open

    /** What planning one recipient of one command works with. */
    private data class Planned(
        val entry: CatalogueEntry,
        val command: NoticeCommand,
        val preferences: AccountPreferences,
        val now: Instant,
    )

    private fun delivery(
        planned: Planned,
        channel: Channel,
        held: Boolean,
    ) = Delivery(
        id = UUID.randomUUID(),
        eventId = planned.command.eventId,
        firmId = planned.command.firmId,
        accountId = planned.preferences.accountId,
        eventKey = planned.entry.key,
        channel = channel,
        status = if (held) DeliveryStatus.HELD else DeliveryStatus.SCHEDULED,
        attempts = 0,
        refs = planned.command.refs,
        dueAt = dueAt(channel, planned.preferences, planned.now),
        readAt = null,
        createdAt = planned.now,
    )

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
