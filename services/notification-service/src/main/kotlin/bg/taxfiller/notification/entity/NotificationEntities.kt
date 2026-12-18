package bg.taxfiller.notification.entity

import java.time.Instant
import java.time.LocalTime
import java.util.UUID

/** A `notification_preference` row. */
data class PreferenceEntity(
    val accountId: UUID,
    val locale: String,
    val quietStart: LocalTime?,
    val quietEnd: LocalTime?,
)

/** A `notification_setting` row. */
data class SettingEntity(
    val eventKey: String,
    val channel: String,
    val enabled: Boolean,
)

/** A `device_token` row: the token only sealed, with its keyed hash. */
data class DeviceTokenEntity(
    val id: UUID,
    val accountId: UUID,
    val tokenIndex: String,
    val tokenSealed: String,
    val keyId: String,
    val platform: String,
    val registeredAt: Instant,
    val lastSeenAt: Instant,
)

/** A `push_ticket` row: the provider's ticket for one push to one device, waiting for its receipt. */
data class PushTicketEntity(
    val ticketId: String,
    val deviceId: UUID,
    val createdAt: Instant,
)

/** A `notification_delivery` row: ids, key, channel and outcome; no text, no address. */
data class DeliveryEntity(
    val id: UUID,
    val eventId: UUID,
    val firmId: UUID,
    val accountId: UUID,
    val eventKey: String,
    val channel: String,
    val status: String,
    val attempts: Int,
    val refs: String,
    val dueAt: Instant,
    val readAt: Instant?,
    val createdAt: Instant,
)

/** A `notification_mute` row (the account and firm are the lookup keys, not part of the row). */
data class MuteEntity(
    val kind: String,
    val sourceId: UUID,
    val until: Instant?,
)

/** A `notification_digest` row. */
data class DigestEntity(
    val accountId: UUID,
    val hour: Int,
    val lastDay: java.time.LocalDate?,
)

/** A device token as the re-seal job (P07) sees it: the device id (the associated data), the key id and the sealed token. */
data class SealedDeviceToken(
    val id: UUID,
    val keyId: String,
    val tokenSealed: String,
)
