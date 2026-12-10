package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.AccountPreferences
import bg.taxfiller.notification.model.CatalogueEntry
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.PreferenceChange
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.repository.PreferenceRepository
import java.util.UUID

/** An account's preferences next to the catalogue keys they apply to. */
data class PreferencesView(
    val preferences: AccountPreferences,
    val entries: List<CatalogueEntry>,
)

/**
 * The caller's own notification settings: language, quiet hours and per key and channel on or off. Only channels the
 * catalogue allows for a key can be set; a locked key cannot be changed. Every key is listed, member and portal ones
 * alike: one account can be both.
 */
class PreferenceService(
    private val context: NoticeContext,
    private val repository: PreferenceRepository,
    private val mapper: NoticeMapper,
    private val tx: TransactionRunner,
) {
    fun view(accountId: UUID): PreferencesView = PreferencesView(context.preferences.of(accountId), entries())

    fun update(
        accountId: UUID,
        change: PreferenceChange,
    ): PreferencesView {
        change.settings.forEachIndexed { index, setting -> check(index, setting) }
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
        }
        return view(accountId)
    }

    private fun check(
        index: Int,
        setting: ChannelSetting,
    ) {
        val entry = context.catalogue.catalogue().find(setting.eventKey)
        val field = "settings[$index]"
        when {
            entry == null -> throw PreferenceRejectedException("unknown_event_key", "$field.eventKey")
            !entry.allows(setting.channel) -> throw PreferenceRejectedException("channel_not_allowed", "$field.channel")
            entry.locked -> throw PreferenceRejectedException("setting_locked", field)
        }
    }

    private fun entries(): List<CatalogueEntry> =
        context.catalogue
            .catalogue()
            .entries.values
            .sortedWith(compareBy({ it.audience }, { it.key }))
}
