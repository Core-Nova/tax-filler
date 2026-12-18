package bg.taxfiller.insights.client

import bg.taxfiller.insights.model.StreamReplay
import bg.taxfiller.insights.model.Subscription
import bg.taxfiller.messaging.Bus
import bg.taxfiller.messaging.Event
import io.nats.client.Connection
import io.nats.client.JetStreamApiException
import io.nats.client.JetStreamSubscription
import io.nats.client.PullSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.DeliverPolicy
import org.slf4j.LoggerFactory
import java.time.Duration

/**
 * [StreamReplay] over NATS JetStream: a pull consumer per subject that starts at the stream's first message and
 * acknowledges nothing, so the durable consumers' positions are left alone. Stops when a fetch comes back empty. A
 * message its handler cannot apply is logged (subject only, never the payload) and skipped. The consumer is named
 * `<durable>-rebuild` (P06a: NATS lets this user read only consumers it names, never a random one) and deleted before
 * and after the read, so a second rebuild starts from the first message again.
 */
class NatsStreamReplay(
    private val url: String,
) : StreamReplay {
    private val log = LoggerFactory.getLogger(NatsStreamReplay::class.java)

    override fun replay(subscription: Subscription): Int =
        Bus.connect(url, "insights-service-rebuild").use { connection ->
            val stream = subscription.stream
            Bus.ensureStream(connection, stream.name, stream.subjects, stream.maxAge)
            val name = replayName(subscription)
            deleteConsumer(connection, stream.name, name)
            val sub = subscribe(connection, subscription, name)
            try {
                drain(sub, subscription)
            } finally {
                sub.unsubscribe()
                deleteConsumer(connection, stream.name, name)
            }
        }

    private fun deleteConsumer(
        connection: Connection,
        stream: String,
        name: String,
    ) {
        try {
            connection.jetStreamManagement().deleteConsumer(stream, name)
        } catch (e: JetStreamApiException) {
            if (e.apiErrorCode != CONSUMER_NOT_FOUND) throw e
        }
    }

    private fun subscribe(
        connection: Connection,
        subscription: Subscription,
        name: String,
    ): JetStreamSubscription {
        val config =
            ConsumerConfiguration
                .builder()
                .name(name)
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

    companion object {
        /** The name of the replay consumer of one durable (the NATS user may create, read and delete only this one). */
        fun replayName(subscription: Subscription): String = "${subscription.durable}-rebuild"

        private const val CONSUMER_NOT_FOUND = 10014
        private const val BATCH = 200
        private val WAIT: Duration = Duration.ofSeconds(1)
        private val INACTIVE: Duration = Duration.ofMinutes(1)
    }
}
