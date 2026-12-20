package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.model.NoticeRefusal
import org.slf4j.LoggerFactory

/**
 * V27: enforces a key's declared audience when a `notify.requested` command is taken. The command carries account ids
 * only, so the publisher declares the audience of its recipients (`recipientAudience`, `member` or `contact`):
 *
 * - declared and not the key's audience (or not a known code): refused, `audience_mismatch`, whatever the flag says;
 * - not declared on a `restricted` key: refused, `audience_undeclared`, while `notifications.audience_strict` is on for
 *   the firm; off, the command goes through and `notification.audience.would_refuse` counts it;
 * - not declared on any other key: nothing changes.
 *
 * A refused command is acknowledged by the caller (never retried) and nothing is stored or sent.
 */
class AudienceGuard(
    private val flags: FeatureFlags,
    private val metrics: NoticeMetrics,
) {
    private val log = LoggerFactory.getLogger(AudienceGuard::class.java)

    /** The refusal for [command] sent with [entry]'s key, null when it may be planned. */
    fun refusal(
        entry: CatalogueEntry,
        command: NoticeCommand,
    ): NoticeRefusal? {
        val declared = command.recipientAudience
        if (declared != null) return if (declared == entry.audience.code) null else NoticeRefusal.AUDIENCE_MISMATCH
        if (!entry.restricted) return null
        if (flags.enabled(FeatureFlags.AUDIENCE_STRICT, command.firmId.toString())) return NoticeRefusal.AUDIENCE_UNDECLARED
        metrics.wouldRefuse(NoticeRefusal.AUDIENCE_UNDECLARED)
        log.warn(
            "notice audience undeclared, sent because strict mode is off eventId={} key={} reason={}",
            command.eventId,
            entry.key,
            NoticeRefusal.AUDIENCE_UNDECLARED.code,
        )
        return null
    }
}
