package bg.taxfiller.notification.dto

import java.time.Instant

/** `GET /v1/users/me/export`: what was sent to the caller and how it ended. No address, no body, no provider detail. */
data class NotificationExportDto(
    val messages: List<ExportMessageDto>,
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
