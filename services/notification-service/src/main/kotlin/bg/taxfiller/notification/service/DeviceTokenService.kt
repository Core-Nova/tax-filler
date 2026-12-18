package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.entity.DeviceTokenEntity
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.DeviceToken
import bg.taxfiller.notification.model.InvalidDeviceTokenException
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.DeviceTokenRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/** A registration's result: the device and whether it was new (201) or seen before (200). */
data class Registration(
    val device: DeviceToken,
    val created: Boolean,
)

/**
 * The caller's push devices. Registering a token that is already known refreshes it (and moves it to the caller: a
 * device belongs to whoever signed in last); the app removes its device on sign-out. Tokens are sealed at rest and
 * never returned, logged or put in an event.
 */
class DeviceTokenService(
    private val repository: DeviceTokenRepository,
    private val cipher: TokenCipher,
    private val mapper: NoticeMapper,
    private val tx: TransactionRunner,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(DeviceTokenService::class.java)

    fun register(
        accountId: UUID,
        token: String,
        platform: String,
    ): Registration {
        if (!EXPO_TOKEN.matches(token)) throw InvalidDeviceTokenException("invalid_device_token")
        if (platform !in PLATFORMS) throw InvalidDeviceTokenException("invalid_platform")
        val index = cipher.index(token)
        val now = clock.instant()
        val registration =
            tx.inTransaction {
                val known = repository.findByAnyIndex(cipher.indexes(token))
                if (known != null) {
                    repository.refresh(known.id, accountId, platform, now)
                    Registration(mapper.toModel(known.copy(accountId = accountId, platform = platform, lastSeenAt = now)), false)
                } else {
                    val id = UUID.randomUUID()
                    val sealed = cipher.seal(token, id.toString())
                    val row = DeviceTokenEntity(id, accountId, index, sealed.payload, sealed.keyId, platform, now, now)
                    repository.insert(row)
                    Registration(mapper.toModel(row), true)
                }
            }
        log.info("device registered device={} platform={} new={}", registration.device.id, platform, registration.created)
        return registration
    }

    fun list(accountId: UUID): List<DeviceToken> = repository.forAccount(accountId).map(mapper::toModel)

    /** False when [deviceId] is not one of the caller's devices. */
    fun remove(
        accountId: UUID,
        deviceId: UUID,
    ): Boolean {
        val removed = repository.delete(deviceId, accountId)
        if (removed) log.info("device removed device={}", deviceId)
        return removed
    }

    private companion object {
        /** `ExponentPushToken[...]` or `ExpoPushToken[...]`, as the Expo SDK hands it to the app. */
        val EXPO_TOKEN = Regex("^Expo(nent)?PushToken\\[[A-Za-z0-9_-]{8,200}]$")
        val PLATFORMS = setOf("ios", "android", "web")
    }
}
