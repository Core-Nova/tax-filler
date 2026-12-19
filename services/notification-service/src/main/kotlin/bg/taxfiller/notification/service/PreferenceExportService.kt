package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.EmailCategoryExport
import bg.taxfiller.notification.model.PreferenceExport
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import bg.taxfiller.notification.repository.PreferenceExportRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.security.Principal
import org.slf4j.LoggerFactory
import java.util.UUID

/**
 * "Export my data" (AX11): every preference record of the caller. The firm's own defaults are not the account's
 * data and are left out; device tokens and numbers are never read here. Only counts are logged.
 */
class PreferenceExportService(
    private val preferences: PreferenceRepository,
    private val emailPreferences: EmailPreferenceRepository,
    private val textPreferences: TextPreferenceRepository,
    private val digests: DigestRepository,
    private val perFirm: PreferenceExportRepository,
) {
    private val log = LoggerFactory.getLogger(PreferenceExportService::class.java)

    fun export(principal: Principal): PreferenceExport {
        val owner = UUID.fromString(principal.subject)
        val off = emailPreferences.disabled(owner)
        val result =
            PreferenceExport(
                preference = preferences.find(owner),
                channels = preferences.settings(owner),
                email = EmailCategory.entries.map { EmailCategoryExport(it.code, it !in off) },
                viberOptIn = textPreferences.viberOptIn(owner),
                digest = digests.find(owner),
                urgentOnly = perFirm.urgentOnly(owner),
                mutes = perFirm.mutes(owner),
            )
        log.info("preferences exported user={} channels={} mutes={}", owner, result.channels.size, result.mutes.size)
        return result
    }
}
