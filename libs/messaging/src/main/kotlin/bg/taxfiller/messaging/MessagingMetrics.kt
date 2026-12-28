package bg.taxfiller.messaging

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Metrics
import io.micrometer.core.instrument.Tags
import io.nats.client.Connection
import io.nats.client.ConnectionListener
import io.nats.client.api.ConsumerInfo
import org.slf4j.LoggerFactory
import java.time.Duration
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

/**
 * OP19: what the messaging path reports for the alerts of `deploy/platform/monitoring/rules.yaml`. Tags are names the
 * code fixed (outbox name, stream, durable consumer, NATS client name) and words (`publish`, `pass`); never a subject
 * with an id, a message id, a payload or anything about a person. The `service` and `environment` labels come from the
 * service's common tags and the scrape (libs/web, `monitors.yaml`).
 */
interface MessagingMetrics {
    fun outboxPublished(
        outbox: String,
        count: Int,
    )

    /** [kind] is [PUBLISH] (one row failed) or [PASS] (the whole relay pass failed, usually the database). */
    fun outboxFailed(
        outbox: String,
        kind: String,
    )

    fun outboxBacklog(
        outbox: String,
        backlog: OutboxBacklog,
    )

    fun consumerPending(
        stream: String,
        consumer: String,
        pending: Long,
        ackPending: Long,
    )

    /** A delivery failed and its message now waits the last backoff step (parked); counted again at each failed try. */
    fun deliveryParked(
        stream: String,
        consumer: String,
    )

    /** A message was terminated after its last allowed delivery (only consumers with a delivery limit). */
    fun deliveryGivenUp(
        stream: String,
        consumer: String,
    )

    /** A live connection of [client] lost its server (it reconnects by itself). */
    fun natsDisconnected(client: String)

    /** A connection of [client] that was counted as disconnected is back, or closed. */
    fun natsRecovered(client: String)

    /** A first connect of [client] failed (the caller retries). */
    fun natsConnectFailed(client: String)

    companion object {
        const val PUBLISH = "publish"
        const val PASS = "pass"
    }
}

/** [MessagingMetrics] as Micrometer meters on [registry]; names are listed in libs/messaging/README.md (OP19). */
class MicrometerMessagingMetrics(
    private val registry: MeterRegistry,
) : MessagingMetrics {
    private val outboxes = ConcurrentHashMap<String, Pair<AtomicLong, AtomicLong>>()
    private val consumers = ConcurrentHashMap<Pair<String, String>, Pair<AtomicLong, AtomicLong>>()
    private val disconnected = ConcurrentHashMap<String, AtomicLong>()

    override fun outboxPublished(
        outbox: String,
        count: Int,
    ) {
        counter(OUTBOX_PUBLISHED, Tags.of(OUTBOX, outbox)).increment(count.toDouble())
    }

    override fun outboxFailed(
        outbox: String,
        kind: String,
    ) {
        counter(OUTBOX_FAILURES, Tags.of(OUTBOX, outbox, KIND, kind)).increment()
    }

    override fun outboxBacklog(
        outbox: String,
        backlog: OutboxBacklog,
    ) {
        val (rows, age) =
            outboxes.computeIfAbsent(outbox) {
                val tags = Tags.of(OUTBOX, it)
                gauge(OUTBOX_UNPUBLISHED, tags) to gauge(OUTBOX_OLDEST_SECONDS, tags)
            }
        rows.set(backlog.rows)
        age.set(backlog.oldestAge.seconds.coerceAtLeast(0))
    }

    override fun consumerPending(
        stream: String,
        consumer: String,
        pending: Long,
        ackPending: Long,
    ) {
        val (waiting, unacked) =
            consumers.computeIfAbsent(stream to consumer) {
                val tags = Tags.of(STREAM, it.first, CONSUMER, it.second)
                // present from the start with 0: an alert on growth would miss a counter that first appears as 1
                counter(CONSUMER_PARKED, tags)
                counter(CONSUMER_GIVEN_UP, tags)
                gauge(CONSUMER_PENDING, tags) to gauge(CONSUMER_ACK_PENDING, tags)
            }
        waiting.set(pending)
        unacked.set(ackPending)
    }

    override fun deliveryParked(
        stream: String,
        consumer: String,
    ) = counter(CONSUMER_PARKED, Tags.of(STREAM, stream, CONSUMER, consumer)).increment()

    override fun deliveryGivenUp(
        stream: String,
        consumer: String,
    ) = counter(CONSUMER_GIVEN_UP, Tags.of(STREAM, stream, CONSUMER, consumer)).increment()

    override fun natsDisconnected(client: String) {
        disconnectedOf(client).incrementAndGet()
        counter(NATS_DISCONNECTS, Tags.of(CLIENT, client)).increment()
    }

    override fun natsRecovered(client: String) {
        disconnectedOf(client).updateAndGet { (it - 1).coerceAtLeast(0) }
    }

    override fun natsConnectFailed(client: String) {
        disconnectedOf(client)
        counter(NATS_CONNECT_FAILURES, Tags.of(CLIENT, client)).increment()
    }

    private fun disconnectedOf(client: String): AtomicLong =
        disconnected.computeIfAbsent(client) {
            gauge(NATS_DISCONNECTED, Tags.of(CLIENT, it))
        }

    private fun counter(
        name: String,
        tags: Tags,
    ): Counter = Counter.builder(name).tags(tags).register(registry)

    private fun gauge(
        name: String,
        tags: Tags,
    ): AtomicLong {
        val holder = AtomicLong()
        Gauge
            .builder(name, holder) { it.get().toDouble() }
            .tags(tags)
            .strongReference(true)
            .register(registry)
        return holder
    }

    companion object {
        const val OUTBOX_PUBLISHED = "taxfiller.outbox.published"
        const val OUTBOX_FAILURES = "taxfiller.outbox.publish.failures"
        const val OUTBOX_UNPUBLISHED = "taxfiller.outbox.unpublished"
        const val OUTBOX_OLDEST_SECONDS = "taxfiller.outbox.oldest.unpublished.seconds"
        const val CONSUMER_PENDING = "taxfiller.messaging.consumer.pending"
        const val CONSUMER_ACK_PENDING = "taxfiller.messaging.consumer.ack_pending"
        const val CONSUMER_PARKED = "taxfiller.messaging.consumer.parked"
        const val CONSUMER_GIVEN_UP = "taxfiller.messaging.consumer.given_up"
        const val NATS_DISCONNECTED = "taxfiller.messaging.nats.disconnected"
        const val NATS_DISCONNECTS = "taxfiller.messaging.nats.disconnects"
        const val NATS_CONNECT_FAILURES = "taxfiller.messaging.nats.connect.failures"
        private const val OUTBOX = "outbox"
        private const val KIND = "kind"
        private const val STREAM = "stream"
        private const val CONSUMER = "consumer"
        private const val CLIENT = "client"
    }
}

/**
 * The process-wide [MessagingMetrics] that the relay, consumers and connections use unless a test gives them another:
 * Micrometer's global registry, to which Spring Boot binds the service's registry (`/actuator/prometheus`). A test may
 * [install] its own; a metrics call that throws is logged (class name only) and ignored, so a meter can never change how
 * a message is published, acknowledged or retried.
 */
object MessagingMeters : MessagingMetrics {
    private val log = LoggerFactory.getLogger(MessagingMeters::class.java)
    private val global: MessagingMetrics by lazy { MicrometerMessagingMetrics(Metrics.globalRegistry) }
    private val delegate = AtomicReference<MessagingMetrics?>(null)

    /** Replaces the global registry's meters (null restores them). */
    fun install(metrics: MessagingMetrics?) {
        delegate.set(metrics)
    }

    private fun safely(block: MessagingMetrics.() -> Unit) {
        runCatching { (delegate.get() ?: global).block() }
            .onFailure { log.warn("messaging metric not recorded error={}", it.javaClass.simpleName) }
    }

    override fun outboxPublished(
        outbox: String,
        count: Int,
    ) = safely { outboxPublished(outbox, count) }

    override fun outboxFailed(
        outbox: String,
        kind: String,
    ) = safely { outboxFailed(outbox, kind) }

    override fun outboxBacklog(
        outbox: String,
        backlog: OutboxBacklog,
    ) = safely { outboxBacklog(outbox, backlog) }

    override fun consumerPending(
        stream: String,
        consumer: String,
        pending: Long,
        ackPending: Long,
    ) = safely { consumerPending(stream, consumer, pending, ackPending) }

    override fun deliveryParked(
        stream: String,
        consumer: String,
    ) = safely { deliveryParked(stream, consumer) }

    override fun deliveryGivenUp(
        stream: String,
        consumer: String,
    ) = safely { deliveryGivenUp(stream, consumer) }

    override fun natsDisconnected(client: String) = safely { natsDisconnected(client) }

    override fun natsRecovered(client: String) = safely { natsRecovered(client) }

    override fun natsConnectFailed(client: String) = safely { natsConnectFailed(client) }
}

/**
 * Follows one NATS connection's state for [MessagingMetrics]: a disconnect is counted once until the connection is back
 * (or closed), so `taxfiller_messaging_nats_disconnected` is the number of this client's connections without a server.
 */
class NatsConnectionMeter(
    private val client: String,
    private val metrics: MessagingMetrics = MessagingMeters,
) : ConnectionListener {
    private val down = AtomicBoolean(false)

    override fun connectionEvent(
        conn: Connection?,
        type: ConnectionListener.Events?,
    ) {
        when (type) {
            ConnectionListener.Events.DISCONNECTED -> if (down.compareAndSet(false, true)) metrics.natsDisconnected(client)
            ConnectionListener.Events.CONNECTED,
            ConnectionListener.Events.RECONNECTED,
            ConnectionListener.Events.CLOSED,
            -> if (down.compareAndSet(true, false)) metrics.natsRecovered(client)
            else -> Unit
        }
    }
}

/**
 * Samples a durable consumer's backlog at most once per [every] (OP19): `pending` (in the stream, not yet delivered) and
 * `ack_pending` (delivered, not yet acknowledged). A failed sample is skipped; the consumer goes on.
 */
class ConsumerLagSampler(
    private val stream: String,
    private val consumer: String,
    private val metrics: MessagingMetrics = MessagingMeters,
    private val every: Duration = Duration.ofSeconds(DEFAULT_EVERY_SECONDS),
    private val nanoTime: () -> Long = System::nanoTime,
) {
    private var last: Long? = null

    @Suppress("TooGenericExceptionCaught") // a failed sample must never stop the consumer
    fun sample(info: () -> ConsumerInfo) {
        val now = nanoTime()
        val previous = last
        if (previous != null && now - previous < every.toNanos()) return
        last = now
        try {
            val current = info()
            metrics.consumerPending(stream, consumer, current.numPending, current.numAckPending)
        } catch (e: Exception) {
            LoggerFactory.getLogger(ConsumerLagSampler::class.java).debug("consumer lag not sampled error={}", e.javaClass.simpleName)
        }
    }

    private companion object {
        const val DEFAULT_EVERY_SECONDS = 30L
    }
}
