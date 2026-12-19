package bg.taxfiller.messaging

import io.kotest.matchers.shouldBe
import io.nats.client.Connection
import io.nats.client.impl.Headers
import io.nats.client.impl.NatsMessage
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicInteger

/** Runs against the real NATS from `pnpm infra:up` on localhost:4222, with a throwaway stream per test. */
class MessagingTest {
    private lateinit var nc: Connection
    private val tag = "t" + System.nanoTime().toString(36)
    private val stream = tag.uppercase()
    private val subject = "$tag.thing"
    private val consumers = mutableListOf<DurableConsumer>()

    @BeforeEach
    fun connect() {
        nc = Bus.connect("nats://localhost:4222", "messaging-test")
        Bus.ensureStream(nc, stream, listOf("$tag.>"))
    }

    @AfterEach
    fun cleanup() {
        consumers.forEach { it.close() }
        runCatching { nc.jetStreamManagement().deleteStream(stream) }
        nc.close()
    }

    private fun publish(
        body: String,
        id: String,
    ) {
        nc.jetStream().publish(
            NatsMessage
                .builder()
                .subject(subject)
                .headers(Headers().add("Nats-Msg-Id", id))
                .data(body.toByteArray())
                .build(),
        )
    }

    private fun consume(
        idempotency: IdempotencyStore? = null,
        maxDeliveries: Int = 3,
        onGiveUp: (Event, Throwable) -> Unit = { _, _ -> },
        handler: (Event) -> Unit,
    ) = DurableConsumer(
        nc,
        ConsumerSettings(
            stream,
            "test-consumer",
            subject,
            maxDeliveries = maxDeliveries,
            backoff = listOf(Duration.ofMillis(100)),
            fetchWait = Duration.ofMillis(200),
        ),
        idempotency,
        onGiveUp = onGiveUp,
        handler = handler,
    ).also {
        consumers += it
        it.start()
    }

    private fun waitFor(
        seconds: Long = 10,
        condition: () -> Boolean,
    ): Boolean {
        val end = System.nanoTime() + seconds * 1_000_000_000
        while (System.nanoTime() < end) {
            if (condition()) return true
            // test-quality: allow-sleep polls a real NATS consumer
            Thread.sleep(50)
        }
        return condition()
    }

    /**
     * (pending, ack pending) of the consumer; (-1, -1) while the consumer does not exist yet: the consumer's own thread
     * creates it, and on a loaded machine (the full parallel build) that happens after the test has published.
     */
    private fun pending(): Pair<Long, Long> =
        try {
            nc.jetStreamManagement().getConsumerInfo(stream, "test-consumer").let { it.numPending to it.numAckPending.toLong() }
        } catch (_: io.nats.client.JetStreamApiException) {
            -1L to -1L
        }

    @Test
    fun `a message is delivered and acknowledged after the handler returns`() {
        val seen = ConcurrentLinkedQueue<String>()
        consume { seen += String(it.data) }
        publish("hello", "m1")
        waitFor { seen.size == 1 } shouldBe true
        seen.single() shouldBe "hello"
        waitFor { pending() == (0L to 0L) } shouldBe true
    }

    @Test
    fun `a payload of a newer schema version with unknown fields reaches the handler once, as it is, and is acknowledged`() {
        val seen = ConcurrentLinkedQueue<Event>()
        val gaveUp = AtomicInteger()
        // an upcaster for another subject and an older step exist; none applies to a version this build has not heard of
        val upcasters = Upcasters(mapOf((subject to 1) to EventUpcaster { it.put("touched", true) }))
        val c =
            DurableConsumer(
                nc,
                ConsumerSettings(stream, "test-consumer", subject, fetchWait = Duration.ofMillis(200)),
                onGiveUp = { _, _ -> gaveUp.incrementAndGet() },
                upcasters = upcasters,
            ) { seen += it }
        consumers += c
        c.start()
        publish(String(FutureEvents.newer(subject, """{"eventId":"e-1","userId":"u-1"}""")), "future-1")
        waitFor { seen.size == 1 } shouldBe true
        val event = seen.single()
        event.schemaVersion shouldBe 2
        String(event.data).contains(FutureEvents.UNKNOWN_FIELD) shouldBe true
        String(event.data).contains("touched") shouldBe false
        event.deliveries shouldBe 1L
        waitFor { pending() == (0L to 0L) } shouldBe true
        gaveUp.get() shouldBe 0
    }

    @Test
    fun `a failing handler gets the message again and success then acknowledges it`() {
        val attempts = AtomicInteger()
        val deliveries = ConcurrentLinkedQueue<Long>()
        consume {
            deliveries += it.deliveries
            if (attempts.incrementAndGet() < 2) error("boom")
        }
        publish("retry me", "m2")
        waitFor { attempts.get() == 2 } shouldBe true
        deliveries.toList() shouldBe listOf(1L, 2L)
        waitFor { pending() == (0L to 0L) } shouldBe true
    }

    @Test
    fun `a message that keeps failing is terminated after the maximum deliveries`() {
        val attempts = AtomicInteger()
        val gaveUp = AtomicInteger()
        consume(maxDeliveries = 3, onGiveUp = { _, _ -> gaveUp.incrementAndGet() }) {
            attempts.incrementAndGet()
            error("always")
        }
        publish("poison", "m3")
        waitFor { gaveUp.get() == 1 } shouldBe true
        // test-quality: allow-sleep proves a negative: no redelivery after the last attempt
        Thread.sleep(1_000)
        attempts.get() shouldBe 3
        waitFor { pending() == (0L to 0L) } shouldBe true
    }

    @Test
    fun `the same event id is handled once`() {
        val handled = AtomicInteger()
        val store = InMemoryIdempotencyStore()
        // different NATS ids, so the stream does not drop the second one; the handler's key is the same
        val c =
            DurableConsumer(
                nc,
                ConsumerSettings(stream, "test-consumer", subject, fetchWait = Duration.ofMillis(200)),
                store,
                idOf = { String(it.data) },
            ) { handled.incrementAndGet() }
        consumers += c
        c.start()
        publish("event-a", "n1")
        publish("event-a", "n2")
        publish("event-b", "n3")
        waitFor { pending() == (0L to 0L) && handled.get() >= 2 } shouldBe true
        // test-quality: allow-sleep proves a negative: the duplicate is not handled
        Thread.sleep(500)
        handled.get() shouldBe 2
    }

    @Test
    fun `a failed event can be retried because its id is forgotten`() {
        val store = InMemoryIdempotencyStore()
        store.firstTime("x") shouldBe true
        store.firstTime("x") shouldBe false
        store.forget("x")
        store.firstTime("x") shouldBe true
    }
}
