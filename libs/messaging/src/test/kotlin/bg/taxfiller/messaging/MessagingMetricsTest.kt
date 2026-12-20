package bg.taxfiller.messaging

import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import io.nats.client.ConnectionListener.Events
import io.nats.client.api.ConsumerInfo
import io.nats.client.support.JsonParser
import org.junit.jupiter.api.Test
import java.io.IOException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** OP19: the meters behind the messaging alerts of deploy/platform/monitoring/rules.yaml. */
class MessagingMetricsTest {
    private val registry = SimpleMeterRegistry()
    private val metrics = MicrometerMessagingMetrics(registry)
    private val now = Instant.parse("2026-12-20T10:00:00Z")

    private fun gauge(
        name: String,
        vararg tags: String,
    ): Double? =
        registry
            .find(name)
            .tags(*tags)
            .gauge()
            ?.value()

    private fun counter(
        name: String,
        vararg tags: String,
    ): Double? =
        registry
            .find(name)
            .tags(*tags)
            .counter()
            ?.count()

    @Test
    fun `the relay counts published rows and failed publishes, and measures the backlog`() {
        val store = BacklogOutbox()
        store.add(UUID.randomUUID(), "user.deleted", "{}", now.minusSeconds(400))
        store.add(UUID.randomUUID(), "user.deleted", "{}", now.minusSeconds(10))
        val publisher = FlakyPublisher(failing = true)
        val relay =
            OutboxRelay(store, publisher, NoTransaction, Clock.fixed(now, ZoneOffset.UTC), failures = {
                    _,
                    _,
                ->
            }, metrics = metrics)

        relay.runOnce() shouldBe 0
        counter(MicrometerMessagingMetrics.OUTBOX_FAILURES, "outbox", "outbox", "kind", "publish") shouldBe 1.0
        gauge(MicrometerMessagingMetrics.OUTBOX_UNPUBLISHED, "outbox", "outbox") shouldBe 2.0
        gauge(MicrometerMessagingMetrics.OUTBOX_OLDEST_SECONDS, "outbox", "outbox") shouldBe 400.0

        publisher.failing = false
        val later = OutboxRelay(store, publisher, NoTransaction, Clock.fixed(now.plusSeconds(600), ZoneOffset.UTC), metrics = metrics)
        later.runOnce() shouldBe 2
        counter(MicrometerMessagingMetrics.OUTBOX_PUBLISHED, "outbox", "outbox") shouldBe 2.0
        gauge(MicrometerMessagingMetrics.OUTBOX_UNPUBLISHED, "outbox", "outbox") shouldBe 0.0
        gauge(MicrometerMessagingMetrics.OUTBOX_OLDEST_SECONDS, "outbox", "outbox") shouldBe 0.0
    }

    @Test
    fun `a failed pass is counted as kind pass, and the backlog is measured at most once per interval`() {
        val broken =
            object : TransactionRunner {
                override fun <T> inTransaction(block: () -> T): T = error("database away")
            }
        val store = BacklogOutbox()
        val relay =
            OutboxRelay(
                store,
                FlakyPublisher(),
                broken,
                Clock.fixed(now, ZoneOffset.UTC),
                OutboxSettings(name = "audit"),
                failures = { _, _ -> },
                metrics = metrics,
            )
        relay.runOnce() shouldBe 0
        relay.runOnce() shouldBe 0
        counter(MicrometerMessagingMetrics.OUTBOX_FAILURES, "outbox", "audit", "kind", "pass") shouldBe 2.0
        store.backlogCalls shouldBe 1
    }

    @Test
    fun `a store that cannot tell its backlog registers no backlog meter, and a throwing store skips the sample`() {
        val relay =
            OutboxRelay(SilentOutbox(failing = false), FlakyPublisher(), NoTransaction, Clock.fixed(now, ZoneOffset.UTC), metrics = metrics)
        relay.runOnce() shouldBe 0
        registry.find(MicrometerMessagingMetrics.OUTBOX_UNPUBLISHED).gauge() shouldBe null
        val failing =
            OutboxRelay(SilentOutbox(failing = true), FlakyPublisher(), NoTransaction, Clock.fixed(now, ZoneOffset.UTC), metrics = metrics)
        failing.runOnce() shouldBe 0
        registry.find(MicrometerMessagingMetrics.OUTBOX_UNPUBLISHED).gauge() shouldBe null
    }

    @Test
    fun `a disconnect is counted once until the connection is back or closed`() {
        val meter = NatsConnectionMeter("filing-service", metrics)
        meter.connectionEvent(null, Events.CONNECTED)
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "filing-service") shouldBe null
        meter.connectionEvent(null, Events.DISCONNECTED)
        meter.connectionEvent(null, Events.DISCONNECTED)
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "filing-service") shouldBe 1.0
        counter(MicrometerMessagingMetrics.NATS_DISCONNECTS, "client", "filing-service") shouldBe 1.0
        meter.connectionEvent(null, Events.RECONNECTED)
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "filing-service") shouldBe 0.0

        val other = NatsConnectionMeter("filing-service", metrics)
        other.connectionEvent(null, Events.DISCONNECTED)
        meter.connectionEvent(null, Events.DISCONNECTED)
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "filing-service") shouldBe 2.0
        other.connectionEvent(null, Events.CLOSED)
        meter.connectionEvent(null, Events.CLOSED)
        meter.connectionEvent(null, Events.CLOSED)
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "filing-service") shouldBe 0.0
        counter(MicrometerMessagingMetrics.NATS_DISCONNECTS, "client", "filing-service") shouldBe 3.0
    }

    @Test
    fun `a failed first connect is counted under the client name and still thrown`() {
        // port 1 on the loopback: nothing listens, the connect is refused at once
        val thrown =
            runCatching { Bus.connect("nats://127.0.0.1:1", "probe-client", NatsCredentials.NONE, metrics) }.exceptionOrNull()
        (thrown is IOException) shouldBe true
        counter(MicrometerMessagingMetrics.NATS_CONNECT_FAILURES, "client", "probe-client") shouldBe 1.0
        gauge(MicrometerMessagingMetrics.NATS_DISCONNECTED, "client", "probe-client") shouldBe 0.0
    }

    @Test
    fun `consumer lag is sampled at most once per interval, and a failed sample is skipped`() {
        var clock = 0L
        val sampler = ConsumerLagSampler("NOTIFY", "notification-email", metrics, Duration.ofSeconds(30)) { clock }
        sampler.sample { info(pending = 7, ackPending = 2) }
        gauge(MicrometerMessagingMetrics.CONSUMER_PENDING, "stream", "NOTIFY", "consumer", "notification-email") shouldBe 7.0
        gauge(MicrometerMessagingMetrics.CONSUMER_ACK_PENDING, "stream", "NOTIFY", "consumer", "notification-email") shouldBe 2.0

        clock += Duration.ofSeconds(10).toNanos()
        sampler.sample { info(pending = 99, ackPending = 0) }
        gauge(MicrometerMessagingMetrics.CONSUMER_PENDING, "stream", "NOTIFY", "consumer", "notification-email") shouldBe 7.0

        clock += Duration.ofSeconds(30).toNanos()
        sampler.sample { throw IOException("server away") }
        clock += Duration.ofSeconds(30).toNanos()
        sampler.sample { info(pending = 0, ackPending = 0) }
        gauge(MicrometerMessagingMetrics.CONSUMER_PENDING, "stream", "NOTIFY", "consumer", "notification-email") shouldBe 0.0
    }

    @Test
    fun `the process-wide meters swallow a throwing delegate`() {
        val throwing =
            object : MessagingMetrics by metrics {
                override fun outboxFailed(
                    outbox: String,
                    kind: String,
                ) = error("registry away")
            }
        MessagingMeters.install(throwing)
        try {
            MessagingMeters.outboxFailed("outbox", MessagingMetrics.PUBLISH)
            MessagingMeters.outboxPublished("outbox", 3)
        } finally {
            MessagingMeters.install(null)
        }
        counter(MicrometerMessagingMetrics.OUTBOX_PUBLISHED, "outbox", "outbox") shouldBe 3.0
    }

    private fun info(
        pending: Long,
        ackPending: Long,
    ): ConsumerInfo = ConsumerInfo(JsonParser.parse("""{"num_pending":$pending,"num_ack_pending":$ackPending}"""))
}

private object NoTransaction : TransactionRunner {
    override fun <T> inTransaction(block: () -> T): T = block()
}

private class FlakyPublisher(
    var failing: Boolean = false,
) : CommandPublisher {
    override fun publish(
        subject: String,
        messageId: String,
        data: ByteArray,
    ) {
        if (failing) error("away")
    }
}

/** An outbox in memory that tells its backlog like JdbcOutboxStore. */
private class BacklogOutbox : OutboxStore {
    private val rows = mutableListOf<Triple<OutboxMessage, Instant, Boolean>>()
    var backlogCalls = 0

    override fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ) {
        rows += Triple(OutboxMessage(id, subject, payloadJson, 0), createdAt, false)
    }

    override fun claimDue(
        now: Instant,
        limit: Int,
    ) = rows.filter { !it.third }.take(limit).map { it.first }

    override fun markPublished(
        id: UUID,
        at: Instant,
    ) {
        val i = rows.indexOfFirst { it.first.id == id }
        rows[i] = rows[i].copy(third = true)
    }

    override fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    ) = Unit

    override fun purgePublishedBefore(cutoff: Instant) = 0

    override fun backlog(now: Instant): OutboxBacklog {
        backlogCalls++
        val waiting = rows.filter { !it.third }
        val oldest = waiting.minOfOrNull { it.second }
        return OutboxBacklog(waiting.size.toLong(), oldest?.let { Duration.between(it, now) } ?: Duration.ZERO)
    }
}

/** A store without a backlog (the interface default), or one whose backlog query fails. */
private class SilentOutbox(
    private val failing: Boolean,
) : OutboxStore {
    override fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ) = Unit

    override fun claimDue(
        now: Instant,
        limit: Int,
    ) = emptyList<OutboxMessage>()

    override fun markPublished(
        id: UUID,
        at: Instant,
    ) = Unit

    override fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    ) = Unit

    override fun purgePublishedBefore(cutoff: Instant) = 0

    override fun backlog(now: Instant): OutboxBacklog? = if (failing) error("database away") else super.backlog(now)
}
