package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.MessageLogEntity
import bg.taxfiller.notification.model.MessageStatus
import java.time.Instant
import java.util.UUID

/** The message log: what was asked of us and how it ended. One row per message id. */
interface MessageLogRepository {
    /** True when the row was created now; false when the message id was already known. */
    fun insertIfAbsent(entry: MessageLogEntity): Boolean

    fun statusOf(messageId: String): MessageStatus?

    fun find(messageId: String): MessageLogEntity?

    /** The account a message was sent to, found by the provider's message id; null when unknown. */
    fun recipientOfProvider(providerId: String): UUID?

    /**
     * Takes the lease on a message that is not final yet and counts a delivery attempt. False when another delivery holds
     * a lease that has not run out: that one is sending it now.
     */
    fun claim(
        messageId: String,
        now: Instant,
        until: Instant,
    ): Boolean

    /** Gives the lease back without a result (the attempt ended on an error, so the next delivery can go at once). */
    fun release(messageId: String)

    fun finish(
        messageId: String,
        status: MessageStatus,
        detail: Outcome,
        now: Instant,
    )
}

/** What is stored when a message reaches a status: a provider id on success, a failure code otherwise. */
data class Outcome(
    val providerId: String? = null,
    val failure: String? = null,
)
