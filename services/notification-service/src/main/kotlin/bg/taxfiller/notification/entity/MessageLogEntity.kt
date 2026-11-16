package bg.taxfiller.notification.entity

import java.time.Instant
import java.util.UUID

/** One row of `message_log`. No address and no body: the recipient is a user id. */
data class MessageLogEntity(
    val messageId: String,
    val template: String,
    val locale: String,
    val recipientUserId: UUID,
    val status: String,
    val reason: String?,
    val failure: String?,
    val providerId: String?,
    val attempts: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
)
