package bg.taxfiller.insights.client

import bg.taxfiller.insights.model.StreamReplay
import bg.taxfiller.insights.model.Subscription
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.Event
import io.nats.client.Connection
import io.nats.client.JetStreamSubscription
import io.nats.client.PullSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.DeliverPolicy
import org.slf4j.LoggerFactory
import java.time.Duration

/**
 * [StreamReplay] over NATS JetStream: an ephemeral pull consumer per subject that starts at the stream's first message
 * and acknowledges nothing, so the durable consumers' positions are left alone. Stops when a fetch comes back empty. A
 * message its handler cannot apply is logged (subject only, never the payload) and skipped.
 */
class NatsStreamReplay(
    private val url: String,
) : StreamReplay {
    private val log = LoggerFactory.getLogger(NatsStreamReplay::class.java)

    override fun replay(subscription: Subscription): Int =
        Bus.connect(url, "insights-service-rebuild").use { connection ->
            val stream = subscription.stream
            Bus.ensureStream(connection, stream.name, stream.subjects, stream.maxAge)
            val sub = subscribe(connection, subscription)
            try {
                drain(sub, subscription)
            } finally {
                sub.unsubscribe()
            }
        }

    private fun subscribe(
        connection: Connection,
        subscription: Subscription,
    ): JetStreamSubscription {
        val config =
            ConsumerConfiguration
                .builder()
                .filterSubject(subscription.subject)
                .deliverPolicy(DeliverPolicy.All)
                .ackPolicy(AckPolicy.None)
                .inactiveThreshold(INACTIVE)
                .build()
        val options =
            PullSubscribeOptions
                .builder()
                .stream(subscription.stream.name)
                .configuration(config)
                .build()
        return connection.jetStream().subscribe(subscription.subject, options)
    }

    private fun drain(
        sub: JetStreamSubscription,
        subscription: Subscription,
    ): Int {
        var read = 0
        while (true) {
            val batch = sub.fetch(BATCH, WAIT)
            if (batch.isEmpty()) return read
            batch.forEach { msg ->
                val event = Event(msg.subject, msg.data, msg.headers?.getFirst("Nats-Msg-Id"), 1)
                runCatching { subscription.handler(event) }
                    .onFailure { log.warn("rebuild skipped a message subject={} error={}", msg.subject, it.javaClass.simpleName) }
                read++
            }
        }
    }

    private companion object {
        const val BATCH = 200
        val WAIT: Duration = Duration.ofSeconds(1)
        val INACTIVE: Duration = Duration.ofMinutes(1)
    }
}
