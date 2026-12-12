package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.ChannelSetting
import bg.taxfiller.notification.model.FirmDefaultChange
import bg.taxfiller.notification.model.FirmDefaultsView
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.FirmSettingsRepository
import java.util.UUID

/**
 * The firm's defaults for the grid (AF20): between an account's own choice and the catalogue's default. Changing one
 * writes only the firm's rows; no account's own choice is touched, so a member who chose for themselves keeps their
 * choice and the others follow the new default. The caller has been checked for the firm's permission, and the firm is
 * the one of the caller's token: a firm sees and changes its own defaults only. A locked key has none.
 */
class FirmDefaultsService(
    private val context: NoticeContext,
    private val repository: FirmSettingsRepository,
    private val mapper: NoticeMapper,
    private val tx: TransactionRunner,
) {
    private val rules = GridRules(context)

    /** The language the caller reads the labels in. */
    fun localeOf(accountId: UUID): TemplateLocale = context.preferences.of(accountId).locale

    fun view(firmId: UUID): FirmDefaultsView =
        FirmDefaultsView(
            context.catalogue
                .catalogue()
                .entries.values
                .sortedWith(compareBy({ it.audience }, { it.key })),
            mapper.toSettings(repository.defaults(firmId)),
        )

    fun update(
        firmId: UUID,
        changes: List<FirmDefaultChange>,
    ): FirmDefaultsView {
        changes.forEachIndexed { index, change -> rules.check("settings[$index]", change.key.eventKey, change.key.channel) }
        tx.inTransaction {
            val now = context.clock.instant()
            changes.forEach {
                val enabled = it.enabled
                if (enabled == null) {
                    repository.removeDefault(firmId, it.key.eventKey, it.key.channel.code)
                } else {
                    repository.saveDefault(firmId, mapper.toEntity(ChannelSetting(it.key.eventKey, it.key.channel, enabled)), now)
                }
            }
        }
        return view(firmId)
    }
}
