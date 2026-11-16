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
        val end = System.currentTimeMillis() + seconds * 1000
        while (System.currentTimeMillis() < end) {
            if (condition()) return true
            Thread.sleep(50)
        }
        return condition()
    }

    private fun pending(): Pair<Long, Long> =
        nc.jetStreamManagement().getConsumerInfo(stream, "test-consumer").let { it.numPending to it.numAckPending.toLong() }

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
