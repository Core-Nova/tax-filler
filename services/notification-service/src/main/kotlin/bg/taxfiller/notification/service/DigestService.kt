package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.Catalogue
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelRequest
import bg.taxfiller.notification.model.ChannelVerdict
import bg.taxfiller.notification.model.Delivery
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.OutgoingEmail
import bg.taxfiller.notification.model.QuietHours
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.SendDecision
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.DeliveryUpdate
import bg.taxfiller.notification.repository.DigestCandidate
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.TemplateRepository
import org.slf4j.LoggerFactory
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import java.util.UUID

/** What the digest sends with: the address book, the provider, the send policy (suppression list, unsubscribe) and the composer. */
class DigestPorts(
    val directory: RecipientDirectory,
    val sender: EmailSender,
    val policy: EmailSendPolicy,
    val composer: DigestComposer,
)

/** Makes the digest e-mail from the `notification_digest` template: parameters checked like those of any other e-mail. */
class DigestComposer(
    private val templates: TemplateRepository,
    private val validator: ParamValidator,
    private val renderer: TemplateRenderer,
    val links: LinkBuilder,
) {
    private val log = LoggerFactory.getLogger(DigestComposer::class.java)

    /** The finished e-mail, or null when the template is missing or refuses its parameters (never retried). */
    fun compose(
        address: String,
        locale: TemplateLocale,
        params: Map<String, String>,
    ): OutgoingEmail? {
        val template = templates.find(TEMPLATE) ?: return null
        return try {
            val rendered = renderer.render(template, locale, validator.validate(template, params))
            OutgoingEmail(address, rendered.subject, rendered.html, rendered.text, template.category)
        } catch (e: RefusedException) {
            log.warn("digest refused reason={}", e.refusal.code)
            null
        }
    }

    private companion object {
        const val TEMPLATE = "notification_digest"
    }
}

/**
 * The daily digest (AF20): non-urgent e-mail of an account that chose it was held (`held`) when it was planned; once a
 * day, from the hour the account chose (Europe/Sofia), this sweep gathers what was held before that hour into one
 * e-mail with a count per kind and one link. No name, amount or message text goes in it.
 *
 * Safe with several replicas: the day is claimed by one conditional update of `notification_digest.last_day`, so
 * exactly one replica sends it; a failed send gives the claim back and the rows stay held for the next sweep. Nothing is
 * sent, and nothing claimed, when nothing is waiting. The Sofia date and hour come from the injected clock, so a day
 * with a clock change (an hour that does not exist, or one that happens twice) still yields one digest. The send
 * policy of every other e-mail applies: a suppressed address or an unsubscribed `digest` category sends nothing and
 * ends the held rows as skipped. Before it is made the verdict of the delivery policy is taken again for every held row, so a client or thread muted, or "urgent only" switched on, after the mail was held keeps it out of the counts (ended skipped with the code). Switched off by the flag `notifications.digest`, held rows are released to go out on
 * their own.
 */
class DigestService(
    private val context: NoticeContext,
    private val digests: DigestRepository,
    private val ports: DigestPorts,
    private val flags: FeatureFlags,
    private val mapper: NoticeMapper,
) {
    private val log = LoggerFactory.getLogger(DigestService::class.java)

    /** Sends the digests that are due; returns how many e-mails went out. */
    fun runDue(): Int {
        val now = context.clock.instant()
        if (!flags.enabled(FeatureFlags.DIGEST, null)) {
            val released = context.deliveries.releaseHeld(null, now)
            if (released > 0) log.info("digest off, held e-mails released count={}", released)
            return 0
        }
        val local = now.atZone(QuietHours.ZONE)
        return digests.candidates(local.hour, local.toLocalDate(), BATCH).count { sendOne(it, local.toLocalDate(), now) }
    }

    private fun sendOne(
        candidate: DigestCandidate,
        today: LocalDate,
        now: Instant,
    ): Boolean {
        val cutoff = ZonedDateTime.of(today, LocalTime.of(candidate.hour, 0), QuietHours.ZONE).toInstant()
        if (cutoff > now || context.deliveries.held(candidate.accountId, cutoff, 1).isEmpty()) return false
        if (!digests.claim(candidate.accountId, today)) return false
        return try {
            deliver(candidate.accountId, context.deliveries.held(candidate.accountId, cutoff, MAX_ROWS).map(mapper::toModel), now)
        } catch (e: Exception) {
            digests.unclaim(candidate.accountId, today, candidate.lastDay)
            log.warn("digest not sent error={}", e.javaClass.simpleName)
            false
        }
    }

    private fun deliver(
        accountId: UUID,
        held: List<Delivery>,
        now: Instant,
    ): Boolean {
        val catalogue = context.catalogue.catalogue()
        val preferences = context.preferences.of(accountId)
        val rows = screen(held, catalogue, preferences, now)
        if (rows.isEmpty()) return false
        val ids = rows.map { it.id }
        val address = ports.directory.lookup(accountId).email ?: return end(ids, "no_address", now)
        val locale = preferences.locale
        val email = compose(address, locale, catalogue, rows) ?: return end(ids, "digest_refused", now)
        return when (val decision = ports.policy.decide(accountId, email)) {
            is SendDecision.Withhold -> end(ids, decision.code, now)
            is SendDecision.Send -> {
                val providerId = ports.sender.send(email.copy(headers = decision.headers))
                // the mail is out: a failure to record it must not give the claim back (a second digest the same day)
                runCatching { finish(ids, DeliveryUpdate(DeliveryStatus.SENT.code, null, providerId.take(MAX_CODE), null, true), now) }
                log.info("digest sent rows={}", ids.size)
                true
            }
        }
    }

    /**
     * The rows still allowed: the verdict is taken again, as when a delivery is sent, because a mute, "urgent only" or
     * the grid may have changed after the mail was held. The blocked ones end as skipped with the verdict's code.
     */
    private fun screen(
        held: List<Delivery>,
        catalogue: Catalogue,
        preferences: AccountPreferences,
        now: Instant,
    ): List<Delivery> {
        val scopes = held.map { it.firmId }.distinct().associateWith { context.scopes.of(preferences.accountId, it, now) }
        val blocked = mutableMapOf<String, MutableList<UUID>>()
        val allowed =
            held.filter { row ->
                val entry = catalogue.find(row.eventKey)
                val verdict =
                    entry?.let {
                        context.policy.verdict(ChannelRequest(it, row.channel, row.refs), preferences, scopes.getValue(row.firmId), now)
                    }
                if (verdict is ChannelVerdict.Block) blocked.getOrPut(verdict.code) { mutableListOf() }.add(row.id)
                verdict !is ChannelVerdict.Block
            }
        blocked.forEach { (code, ids) -> end(ids, code, now) }
        return allowed
    }

    private fun compose(
        address: String,
        locale: TemplateLocale,
        catalogue: Catalogue,
        rows: List<Delivery>,
    ): OutgoingEmail? {
        val params = mapOf("counts" to counts(catalogue, locale, rows), "link" to ports.composer.links.web(homeOf(catalogue, rows)))
        return ports.composer.compose(address, locale, params)
    }

    /** One line per kind of notice, `<count><TAB><label>`, in the label's order; kinds the catalogue no longer has are left out. */
    private fun counts(
        catalogue: Catalogue,
        locale: TemplateLocale,
        rows: List<Delivery>,
    ): String =
        rows
            .groupingBy { it.eventKey }
            .eachCount()
            .mapNotNull { (key, count) -> catalogue.find(key)?.let { it.label.getValue(locale) to count } }
            .sortedBy { it.first }
            .joinToString("\n") { (label, count) -> "${count.coerceAtMost(MAX_COUNT)}\t$label" }

    /** The member home when any held notice is for a member, the account home when all are for the account (O05), else the portal home. */
    private fun homeOf(
        catalogue: Catalogue,
        rows: List<Delivery>,
    ): String {
        val audiences = rows.mapNotNull { catalogue.find(it.eventKey)?.audience }.toSet()
        val home =
            when {
                Audience.MEMBER in audiences -> Audience.MEMBER
                audiences == setOf(Audience.ACCOUNT) -> Audience.ACCOUNT
                else -> Audience.CONTACT
            }
        return catalogue.home.getValue(home)
    }

    private fun end(
        ids: List<UUID>,
        code: String,
        now: Instant,
    ): Boolean {
        finish(ids, DeliveryUpdate(DeliveryStatus.SKIPPED.code, null, null, code, false), now)
        log.info("digest not sent rows={} code={}", ids.size, code)
        return false
    }

    private fun finish(
        ids: List<UUID>,
        update: DeliveryUpdate,
        now: Instant,
    ) {
        context.deliveries.finishHeld(ids, update, now)
        repeat(ids.size) { context.metrics.delivered(Channel.EMAIL, DeliveryStatus.fromCode(update.status)) }
    }

    private companion object {
        const val BATCH = 200
        const val MAX_ROWS = 2000
        const val MAX_COUNT = 9999
        const val MAX_CODE = 128
    }
}
