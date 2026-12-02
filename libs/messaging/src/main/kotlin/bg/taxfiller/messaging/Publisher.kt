package bg.taxfiller.messaging

import io.nats.client.Connection
import io.nats.client.impl.Headers
import io.nats.client.impl.NatsMessage
import java.time.Duration

/** Publishes one command or event; the message id makes a repeated publish harmless. */
interface CommandPublisher {
    fun publish(
        subject: String,
        messageId: String,
        data: ByteArray,
    )
}

/** A JetStream stream a publisher makes sure exists before its first publish. */
data class StreamSpec(
    val name: String,
    val subjects: List<String>,
    val maxAge: Duration,
)

/**
 * Publishes through JetStream. Every JSON-object payload gets `schemaVersion` (PV15, [EventVersions.stamp]) unless it
 * declares one. Connects on first use, so a service starts (and its tests run) without
 * NATS; a publish while NATS is away throws and the caller decides what that means.
 */
class JetStreamCommandPublisher(
    private val url: String,
    private val clientName: String,
    private val stream: StreamSpec,
    /** More streams to make sure of, for a relay that publishes beyond its own stream (`audit.decision.v1` on AUDIT). */
    private val alsoStreams: List<StreamSpec> = emptyList(),
) : CommandPublisher,
    AutoCloseable {
    private var connection: Connection? = null

    @Synchronized
    private fun connected(): Connection {
        connection?.let { return it }
        val created = Bus.connect(url, clientName)
        (listOf(stream) + alsoStreams).forEach { Bus.ensureStream(created, it.name, it.subjects, it.maxAge) }
        connection = created
        return created
    }

    override fun publish(
        subject: String,
        messageId: String,
        data: ByteArray,
    ) {
        val message =
            NatsMessage
                .builder()
                .subject(subject)
                .headers(Headers().add(MESSAGE_ID_HEADER, messageId))
                .data(EventVersions.stamp(subject, data))
                .build()
        connected().jetStream().publish(message)
    }

    @Synchronized
    override fun close() {
        connection?.close()
        connection = null
    }

    private companion object {
        const val MESSAGE_ID_HEADER = "Nats-Msg-Id"
    }
}
