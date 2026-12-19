package bg.taxfiller.notification.model

import bg.taxfiller.notification.entity.DigestEntity
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.entity.SettingEntity
import java.time.Instant
import java.util.UUID

/** One mute of the account in one firm: a client or a thread by id only. */
data class MuteExport(
    val firmId: UUID,
    val kind: String,
    val sourceId: UUID,
    val until: Instant?,
)

/** The "urgent only" choice of the account in one firm. */
data class UrgentOnlyExport(
    val firmId: UUID,
    val urgentOnly: Boolean,
)

/** An e-mail category and whether the account receives it (a category without a row is on). */
data class EmailCategoryExport(
    val category: String,
    val enabled: Boolean,
)

/** Every preference record of one account, as stored; no device token, no number, no address. */
data class PreferenceExport(
    val preference: PreferenceEntity?,
    val channels: List<SettingEntity>,
    val email: List<EmailCategoryExport>,
    val viberOptIn: Boolean,
    val digest: DigestEntity?,
    val urgentOnly: List<UrgentOnlyExport>,
    val mutes: List<MuteExport>,
)
