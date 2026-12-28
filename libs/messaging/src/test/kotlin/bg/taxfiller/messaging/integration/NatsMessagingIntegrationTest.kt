package bg.taxfiller.messaging.integration

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.DurableConsumer
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.InMemoryIdempotencyStore
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.RevokedGrantCache
import bg.taxfiller.messaging.RevokedGrantFeed
import bg.taxfiller.messaging.RevokedGrantFeedSettings
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import io.nats.client.Connection
import io.nats.client.PullSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * TP04g: the messaging lib against the real NATS server (JetStream) of `pnpm infra:up`. Skipped with a reason when the
 * server is not reachable. Every test uses its own stream, subjects and consumers and deletes them afterwards.
 */
class NatsMessagingIntegrationTest {
    private val server = NatsTestServer()
    private val names get() = server.names
    private val mapper = jacksonObjectMapper().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)

    private data class Note(
        val id: String,
        val text: String,
    )

    @BeforeEach
    fun requireNats() {
        server.requireServer()
        server.createStream(server.connect("it-setup"))
    }

    @AfterEach
    fun cleanUp() = server.cleanup()

    private fun publisher() = JetStreamCommandPublisher(server.url, "it-publisher", names.spec)

    private fun settings(
        leaf: String,
        maxDeliveries: Int = 5,
        ackWait: Duration = Duration.ofSeconds(30),
    ) = ConsumerSettings(
        names.stream,
        names.durable(leaf),
        names.subject(leaf),
        maxDeliveries = maxDeliveries,
        backoff = listOf(Duration.ofMillis(200)),
        ackWait = ackWait,
        fetchWait = Duration.ofMillis(300),
    )

    private fun consumerOn(
        nc: Connection,
        settings: ConsumerSettings,
        handler: (Event) -> Unit,
    ) = DurableConsumer(nc, settings, handler = handler).start()

    @Test
    fun `a published event reaches a durable consumer with its message id and a stamped schema version`() {
        publisher().use { pub ->
            val got = LinkedBlockingQueue<Event>()
            pub.publish(names.subject("basic"), "m-1", """{"id":"a","text":"hi"}""".toByteArray())
            consumerOn(server.connect("it-consumer"), settings("basic")) { got.add(it) }.use {
                val event = got.poll(15, TimeUnit.SECONDS)!!
                event.messageId shouldBe "m-1"
                event.deliveries shouldBe 1
                event.schemaVersion shouldBe 1
                mapper.readValue<Note>(event.data) shouldBe Note("a", "hi")
            }
        }
    }

    @Test
    fun `the same message id published twice is stored once`() {
        publisher().use { pub ->
            val subject = names.subject("dedup")
            pub.publish(subject, "same-id", """{"n":1}""".toByteArray())
            pub.publish(subject, "same-id", """{"n":1}""".toByteArray())
            val info = server.connect("it-info").jetStreamManagement().getStreamInfo(names.stream)
            info.streamState.msgCount shouldBe 1
        }
    }

    @Test
    fun `a handler that throws gets the message again with a higher delivery count`() {
        publisher().use { pub ->
            val deliveries = CopyOnWriteArrayList<Long>()
            pub.publish(names.subject("retry"), "m-retry", "{}".toByteArray())
            consumerOn(server.connect("it-consumer"), settings("retry")) {
                deliveries.add(it.deliveries)
                check(it.deliveries > 1) { "first attempt fails" }
            }.use {
                awaitTrue { deliveries.size >= 2 }
                deliveries.toList() shouldContainExactly listOf(1L, 2L)
                awaitTrue { pendingAndUnacked("retry") == 0L to 0 }
            }
        }
    }

    @Test
    fun `a message that fails every time is given up on after the maximum deliveries`() {
        publisher().use { pub ->
            val gaveUp = LinkedBlockingQueue<Long>()
            pub.publish(names.subject("giveup"), "m-giveup", "{}".toByteArray())
            val nc = server.connect("it-consumer")
            val onGiveUp = { e: Event, _: Throwable -> gaveUp.add(e.deliveries).let { } }
            DurableConsumer(nc, settings("giveup", maxDeliveries = 3), onGiveUp = onGiveUp) { error("always fails") }.start().use {
                gaveUp.poll(20, TimeUnit.SECONDS) shouldBe 3L
                awaitTrue { pendingAndUnacked("giveup") == 0L to 0 }
            }
        }
    }

    @Test
    fun `a consumer left by an older release with a delivery limit is taken over and its limit lifted`() {
        publisher().use { pub ->
            val old =
                ConsumerConfiguration
                    .builder()
                    .durable(names.durable("upgrade"))
                    .filterSubject(names.subject("upgrade"))
                    .ackPolicy(AckPolicy.Explicit)
                    .ackWait(Duration.ofSeconds(10))
                    .maxDeliver(2)
                    .build()
            server.connect("it-old").jetStreamManagement().addOrUpdateConsumer(names.stream, old)
            pub.publish(names.subject("upgrade"), "m-upgrade", "{}".toByteArray())
            val deliveries = CopyOnWriteArrayList<Long>()
            val endless = settings("upgrade").copy(maxDeliveries = null)
            consumerOn(server.connect("it-consumer"), endless) {
                deliveries.add(it.deliveries)
                check(it.deliveries > 3) { "fails longer than the old limit" }
            }.use {
                awaitTrue { deliveries.size >= 4 }
                awaitTrue { pendingAndUnacked("upgrade") == 0L to 0 }
            }
            val now = server.connect("it-info").jetStreamManagement().getConsumerInfo(names.stream, names.durable("upgrade"))
            now.consumerConfiguration.maxDeliver shouldBe -1
        }
    }

    @Test
    fun `an unacknowledged message comes back after the ack wait`() {
        publisher().use { pub ->
            pub.publish(names.subject("timeout"), "m-timeout", "{}".toByteArray())
            val nc = server.connect("it-consumer")
            val config =
                ConsumerConfiguration
                    .builder()
                    .durable(names.durable("timeout"))
                    .filterSubject(names.subject("timeout"))
                    .ackPolicy(AckPolicy.Explicit)
                    .ackWait(Duration.ofSeconds(1))
                    .build()
            val sub =
                nc.jetStream().subscribe(
                    names.subject("timeout"),
                    PullSubscribeOptions
                        .builder()
                        .stream(names.stream)
                        .configuration(config)
                        .build(),
                )
            val first = sub.fetch(1, Duration.ofSeconds(5)).single()
            first.metaData().deliveredCount() shouldBe 1
            val second = sub.fetch(1, Duration.ofSeconds(5)).single()
            second.metaData().deliveredCount() shouldBe 2
            second.ackSync(Duration.ofSeconds(5))
        }
    }

    @Test
    fun `a redelivered message id is acknowledged without running the handler again`() {
        publisher().use { pub ->
            val ran = CopyOnWriteArrayList<String>()
            val idOfPayload = { e: Event -> mapper.readTree(e.data).get("key").asText() }
            pub.publish(names.subject("idem"), "wire-1", """{"key":"k-1"}""".toByteArray())
            pub.publish(names.subject("idem"), "wire-2", """{"key":"k-1"}""".toByteArray())
            pub.publish(names.subject("idem"), "wire-3", """{"key":"k-2"}""".toByteArray())
            val nc = server.connect("it-consumer")
            val consumer = DurableConsumer(nc, settings("idem"), InMemoryIdempotencyStore(), idOfPayload) { ran.add(idOfPayload(it)) }
            consumer.start().use {
                awaitTrue { pendingAndUnacked("idem") == 0L to 0 && ran.size >= 2 }
                ran.sorted() shouldContainExactly listOf("k-1", "k-2")
            }
        }
    }

    @Test
    fun `a failed handler leaves its id unhandled so the retry runs`() {
        publisher().use { pub ->
            val attempts = CopyOnWriteArrayList<Long>()
            pub.publish(names.subject("forget"), "m-forget", "{}".toByteArray())
            val nc = server.connect("it-consumer")
            DurableConsumer(nc, settings("forget"), InMemoryIdempotencyStore()) {
                attempts.add(it.deliveries)
                check(it.deliveries > 1)
            }.start().use {
                awaitTrue { attempts.size >= 2 }
                attempts.toList() shouldContainExactly listOf(1L, 2L)
            }
        }
    }

    @Test
    fun `a service user's request is answered on its own reply inbox`() {
        val nc = server.connectAs("filing-service")
        assumeTrue(nc != null, "NATS user filing-service is not configured on this server")
        nc!!.createInbox() shouldStartWith "_INBOX.filing-service."
        val reply = nc.request("\$JS.API.INFO", null, Duration.ofSeconds(5))
        reply.subject shouldStartWith "_INBOX.filing-service."
    }

    @Test
    fun `request and reply between two connections over a core subject`() {
        val responder = server.connect("it-responder")
        val requester = server.connect("it-requester")
        val subject = "itmsgcore.${names.subjectRoot}.echo" // outside the stream, or JetStream would answer first
        val dispatcher = responder.createDispatcher { msg -> responder.publish(msg.replyTo, "re:".toByteArray() + msg.data) }
        dispatcher.subscribe(subject)
        responder.flush(Duration.ofSeconds(5))
        val reply = requester.request(subject, "ping".toByteArray(), Duration.ofSeconds(5))
        String(reply.data) shouldBe "re:ping"
    }

    @Test
    fun `the revoked grant feed follows an ordered consumer and reads a newer payload tolerantly`() {
        publisher().use { pub ->
            // test-quality: allow-clock the real NATS server's timestamps
            val cache = RevokedGrantCache(Clock.systemUTC())
            val feedSettings =
                RevokedGrantFeedSettings(stream = names.spec, subject = names.subject("revoked"), replay = Duration.ofMinutes(5))
            // test-quality: allow-clock the real NATS server's timestamps
            val now = Instant.now()
            val body = """{"grantId":"g-it","occurredAt":"$now","expiresAt":"${now.plusSeconds(600)}","reason":"revoked"}"""
            pub.publish(names.subject("revoked"), "rev-1", FutureEvents.newer(names.subject("revoked"), body))
            // test-quality: allow-clock the real NATS server's timestamps
            RevokedGrantFeed(server.url, "it-feed", cache, Clock.systemUTC(), feedSettings).start().use {
                awaitTrue { "g-it" in cache.ids() }
            }
        }
    }

    @Test
    fun `a consumer reads an event of a newer version with unknown fields and nested ones`() {
        publisher().use { pub ->
            val got = LinkedBlockingQueue<Event>()
            val subject = names.subject("future")
            pub.publish(subject, "m-future", FutureEvents.newer(subject, """{"id":"f","text":"t"}"""))
            consumerOn(server.connect("it-consumer"), settings("future")) { got.add(it) }.use {
                val event = got.poll(15, TimeUnit.SECONDS)!!
                event.schemaVersion shouldBe FutureEvents.newerVersion(subject)
                mapper.readValue<Note>(event.data) shouldBe Note("f", "t")
            }
        }
    }

    @Test
    fun `a consumer runner connects, ensures the stream and delivers`() {
        val got = LinkedBlockingQueue<Event>()
        val runner = ConsumerRunner(server.url, "it-runner", names.spec, settings("runner")) { got.add(it) }
        runner.retryWait = Duration.ofMillis(200)
        runner.start().use {
            awaitTrue { runCatching { server.connect("it-find").jetStreamManagement().getStreamInfo(names.stream) }.isSuccess }
            val id = UUID.randomUUID().toString()
            publisher().use { it.publish(names.subject("runner"), id, "{}".toByteArray()) }
            got.poll(20, TimeUnit.SECONDS)!!.messageId shouldBe id
        }
    }

    /** Pending messages and unacknowledged ones of a durable of this test. */
    private fun pendingAndUnacked(leaf: String): Pair<Long, Int> {
        val info = server.connect("it-info").jetStreamManagement().getConsumerInfo(names.stream, names.durable(leaf))
        return info.numPending to info.numAckPending.toInt()
    }

    private fun awaitTrue(
        seconds: Long = 20,
        condition: () -> Boolean,
    ) {
        val end = System.nanoTime() + Duration.ofSeconds(seconds).toNanos()
        while (System.nanoTime() < end) {
            if (runCatching(condition).getOrDefault(false)) return
            // test-quality: allow-sleep polls a real NATS server
            Thread.sleep(100)
        }
        error("condition not met within $seconds s")
    }
}
