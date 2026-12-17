package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.Channel
import bg.taxfiller.notification.model.ChannelDelivery
import bg.taxfiller.notification.model.DeliveryStatus
import bg.taxfiller.notification.model.DigestChange
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.PreferencesView
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.FirmSettingsRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import java.util.UUID

/** What may be set in the grid: a key of the catalogue, a channel it allows, and not a locked key. Shared by the account and the firm. */
class GridRules(
    private val context: NoticeContext,
) {
    /** Throws a [PreferenceRejectedException] naming [field]; [field] is the part of the request, such as `settings[2]`. */
    fun check(
        field: String,
        eventKey: String,
        channel: Channel,
    ) {
        val entry = context.catalogue.catalogue().find(eventKey)
        when {
            entry == null -> throw PreferenceRejectedException("unknown_event_key", "$field.eventKey")
            !entry.allows(channel) -> throw PreferenceRejectedException("channel_not_allowed", "$field.channel")
            entry.locked -> throw PreferenceRejectedException("setting_locked", field)
        }
    }
}

/**
 * The caller's own notification settings: language, quiet hours, per key and channel on or off, and the daily digest.
 * Only channels the catalogue allows for a key can be set; a locked key cannot be changed. Every key is listed, member
 * and portal ones alike: one account can be both. An own choice beats the firm's default, which beats the catalogue's;
 * a reset removes the own choice. Switching the digest off sends what it held on its own.
 */
class PreferenceService(
    private val context: NoticeContext,
    private val repository: PreferenceRepository,
    private val mapper: NoticeMapper,
    private val tx: TransactionRunner,
    private val extras: PreferenceExtras,
) {
    private val rules = GridRules(context)

    fun view(
        accountId: UUID,
        firmId: UUID? = null,
    ): PreferencesView =
        PreferencesView(
            context.preferences.of(accountId),
            entries(),
            firmId?.let { mapper.toSettings(extras.firmSettings.defaults(it)) } ?: emptyList(),
            extras.flags.enabled(FeatureFlags.DIGEST, null),
            lastDeliveries(accountId),
        )

    private fun lastDeliveries(accountId: UUID): List<ChannelDelivery> =
        context.deliveries.lastPerChannel(accountId).mapNotNull { row ->
            Channel.fromCode(row.channel)?.let { ChannelDelivery(it, DeliveryStatus.fromCode(row.status), row.failure, row.at) }
        }

    fun update(
        accountId: UUID,
        change: PreferenceChange,
        firmId: UUID? = null,
    ): PreferencesView {
        change.settings.forEachIndexed { index, setting -> rules.check("settings[$index]", setting.eventKey, setting.channel) }
        change.resets.forEachIndexed { index, key -> rules.check("resets[$index]", key.eventKey, key.channel) }
        change.digest?.let(::checkDigest)
        tx.inTransaction {
            val now = context.clock.instant()
            val current = context.preferences.of(accountId)
            val next =
                current.copy(
                    locale = change.locale ?: current.locale,
                    quietHours = if (change.changeQuietHours) change.quietHours else current.quietHours,
                )
            repository.save(mapper.toEntity(next), now)
            change.settings.forEach { repository.saveSetting(accountId, mapper.toEntity(it), now) }
            change.resets.forEach { repository.deleteSetting(accountId, it.eventKey, it.channel.code) }
            change.digest?.let { applyDigest(accountId, it) }
        }
        return view(accountId, firmId)
    }

    private fun checkDigest(change: DigestChange) {
        if (!extras.flags.enabled(FeatureFlags.DIGEST, null)) throw PreferenceRejectedException("digest_unavailable", "digest")
        if (change.enabled && change.hour !in HOURS) throw PreferenceRejectedException("invalid_digest_hour", "digest.hour")
    }

    private fun applyDigest(
        accountId: UUID,
        change: DigestChange,
    ) {
        val now = context.clock.instant()
        if (change.enabled) {
            extras.digests.save(accountId, requireNotNull(change.hour), now)
        } else if (extras.digests.remove(accountId)) {
            context.deliveries.releaseHeld(accountId, now)
        }
    }

    private fun entries(): List<CatalogueEntry> =
        context.catalogue
            .catalogue()
            .entries.values
            .sortedWith(compareBy({ it.audience }, { it.key }))

    private companion object {
        val HOURS = 0..23
    }
}

/** What the preference service reads and writes besides the account's own rows: the firm's defaults, the digest, flags. */
class PreferenceExtras(
    val firmSettings: FirmSettingsRepository,
    val digests: DigestRepository,
    val flags: FeatureFlags,
)
