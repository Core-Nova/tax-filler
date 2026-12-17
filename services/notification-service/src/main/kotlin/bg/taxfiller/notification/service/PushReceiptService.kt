package bg.taxfiller.notification.service

import bg.taxfiller.notification.client.PushReceipts
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.PushTicketRepository
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration

/**
 * Reads the receipts of accepted pushes (O06). Expo has them a while after the send and keeps them for a day. A receipt
 * `DeviceNotRegistered` removes the device (the app was uninstalled or the token rotated); any other error is counted in
 * the log by code and the ticket is dropped (the in-app notice is the record). A ticket without a receipt waits for the
 * next sweep and is dropped after [maxAge]. Behind `notifications.push`.
 */
class PushReceiptService(
    private val tickets: PushTicketRepository,
    private val devices: DeviceTokenRepository,
    private val receipts: PushReceipts,
    private val flags: FeatureFlags,
    private val clock: Clock,
    private val minAge: Duration = Duration.ofMinutes(MIN_AGE_MINUTES),
    private val maxAge: Duration = Duration.ofHours(MAX_AGE_HOURS),
) {
    private val log = LoggerFactory.getLogger(PushReceiptService::class.java)

    /** Reads one batch; returns how many tickets were settled (receipt read or too old). */
    fun runDue(): Int {
        if (!flags.enabled(FeatureFlags.PUSH, null)) return 0
        val now = clock.instant()
        val due = tickets.due(now.minus(minAge), BATCH)
        if (due.isEmpty()) return 0
        val answers = receipts.fetch(due.map { it.ticketId })
        val settled = due.filter { answers.containsKey(it.ticketId) || it.createdAt <= now.minus(maxAge) }
        val gone = due.filter { answers[it.ticketId]?.error == DEVICE_GONE }.map { it.deviceId }.toSet()
        answers.values
            .mapNotNull { it.error }
            .filter { it != DEVICE_GONE }
            .forEach { log.warn("push receipt error code={}", it) }
        devices.deleteAll(gone)
        tickets.delete(settled.map { it.ticketId })
        if (gone.isNotEmpty()) log.info("push devices removed after receipts count={}", gone.size)
        return settled.size
    }

    private companion object {
        const val MIN_AGE_MINUTES = 15L
        const val MAX_AGE_HOURS = 24L
        const val BATCH = 1000
        const val DEVICE_GONE = "DeviceNotRegistered"
    }
}
