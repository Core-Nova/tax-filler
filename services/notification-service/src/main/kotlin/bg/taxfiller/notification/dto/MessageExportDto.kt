package bg.taxfiller.notification.dto

import java.time.Instant

/**
 * `GET /v1/users/me/export`: what was sent to the caller and how it ended, and the caller's preferences.
 * No address, no body, no provider detail, no device token, no number.
 */
data class NotificationExportDto(
    val messages: List<ExportMessageDto>,
    val preferences: ExportPreferencesDto,
)

data class ExportMessageDto(
    val template: String,
    val locale: String,
    /** `pending`, `sent`, `failed`, `refused` or `dead`. */
    val status: String,
    /** What triggered the message (an event name), when known. */
    val reason: String?,
    val requestedAt: Instant,
    val updatedAt: Instant,
)

/** Every preference record of the caller. Clients and threads are ids only. */
data class ExportPreferencesDto(
    /** The chosen language; null when the caller never chose one. */
    val locale: String?,
    /** `HH:mm` (Europe/Sofia) start and end; null when there are no quiet hours. */
    val quietHours: ExportQuietHoursDto?,
    /** The caller's own choices per event key and channel (`email`, `push`, `sms`, `viber`, `in_app`); defaults are not listed. */
    val channels: List<ExportChannelDto>,
    /** Every e-mail category with its state; a category never changed is on. */
    val email: List<ExportEmailCategoryDto>,
    val texts: ExportTextsDto,
    /** The daily digest; null when it is off. */
    val digest: ExportDigestDto?,
    /** The "urgent only" choice per firm. */
    val urgentOnly: List<ExportUrgentOnlyDto>,
    val mutes: List<ExportMuteDto>,
)

data class ExportQuietHoursDto(
    val start: String,
    val end: String,
)

data class ExportChannelDto(
    val eventKey: String,
    val channel: String,
    val enabled: Boolean,
)

data class ExportEmailCategoryDto(
    val category: String,
    val enabled: Boolean,
)

data class ExportTextsDto(
    val viberOptIn: Boolean,
)

data class ExportDigestDto(
    /** Hour 0 to 23, Europe/Sofia. */
    val hour: Int,
)

data class ExportUrgentOnlyDto(
    val firmId: String,
    val urgentOnly: Boolean,
)

data class ExportMuteDto(
    val firmId: String,
    /** `client` or `thread`. */
    val kind: String,
    /** The id of the client or the thread; nothing else about it. */
    val id: String,
    /** When the mute ends; null for no end. */
    val until: Instant?,
)
