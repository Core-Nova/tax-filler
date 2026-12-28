package bg.taxfiller.messaging

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import io.nats.client.Connection
import io.nats.client.impl.NatsJetStreamMetaData
import io.nats.client.impl.NatsMessage
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.lang.reflect.Proxy
import java.sql.SQLException
import java.sql.SQLTransientConnectionException
import java.time.Duration

/**
 * A failed event is never lost: how a consumer answers the server after a failure, while the database is away and when
 * its idempotency store cannot be reached. Runs without a NATS server: messages record how they were answered.
 */
class ConsumerRetryTest {
    private val settings =
        ConsumerSettings(
            "STREAM",
            "test-service-cases",
            "case.created.v1",
            backoff = listOf(Duration.ofSeconds(1), Duration.ofSeconds(5), Duration.ofHours(1)),
            databaseWait = Duration.ofMillis(1),
        )
    private val meters = RecordingMeters()

    private class RecordingMeters : MessagingMetrics by MicrometerMessagingMetrics(SimpleMeterRegistry()) {
        val parked = mutableListOf<String>()
        val givenUp = mutableListOf<String>()

        override fun deliveryParked(
            stream: String,
            consumer: String,
        ) {
            parked += "$stream/$consumer"
        }

        override fun deliveryGivenUp(
            stream: String,
            consumer: String,
        ) {
            givenUp += "$stream/$consumer"
        }
    }

    private class Delivery(
        deliveries: Long,
    ) : NatsMessage("case.created.v1", "\$JS.ACK.STREAM.c.$deliveries.1.1.1700000000000000000.0", "{}".toByteArray()) {
        val answers = mutableListOf<String>()

        override fun isJetStream() = true

        override fun metaData(): NatsJetStreamMetaData = NatsJetStreamMetaData(this)

        override fun ackSync(timeout: Duration) {
            answers += "ack"
        }

        override fun term() {
            answers += "term"
        }

        override fun inProgress() {
            answers += "in progress"
        }

        override fun nakWithDelay(nakDelay: Duration) {
            answers += "again in $nakDelay"
        }
    }

    @BeforeEach
    fun install() = MessagingMeters.install(meters)

    @AfterEach
    fun uninstall() = MessagingMeters.install(null)

    private fun consumer(
        settings: ConsumerSettings = this.settings,
        idempotency: IdempotencyStore? = null,
        onGiveUp: (Event, Throwable) -> Unit = { _, _ -> },
        handler: (Event) -> Unit,
    ) = DurableConsumer(noConnection(), settings, idempotency, { "id-1" }, onGiveUp, handler = handler)

    private fun noConnection(): Connection =
        Proxy.newProxyInstance(Connection::class.java.classLoader, arrayOf(Connection::class.java)) { _, _, _ -> null } as Connection

    private fun answersAfter(
        deliveries: Long,
        consumer: DurableConsumer,
    ): List<String> = Delivery(deliveries).also { consumer.process(it) }.answers

    @Test
    fun `without a delivery limit a message always comes back, at the last step for good`() {
        val failing = consumer { error("not yet") }
        answersAfter(1, failing) shouldBe listOf("again in PT1S")
        answersAfter(2, failing) shouldBe listOf("again in PT5S")
        answersAfter(3, failing) shouldBe listOf("again in PT1H")
        answersAfter(500, failing) shouldBe listOf("again in PT1H")
    }

    @Test
    fun `a message at the last step is counted as parked, an earlier one is not`() {
        val failing = consumer { error("not yet") }
        answersAfter(2, failing)
        meters.parked shouldBe emptyList()
        answersAfter(3, failing)
        meters.parked shouldContainExactly listOf("STREAM/test-service-cases")
        meters.givenUp shouldBe emptyList()
    }

    @Test
    fun `the default waits end at one hour and the first five tries fall within three minutes`() {
        val waits = ConsumerSettings("S", "d", "s").backoff
        waits.last() shouldBe Duration.ofHours(1)
        waits.take(4).fold(Duration.ZERO, Duration::plus) shouldBe Duration.ofSeconds(156)
        ConsumerSettings("S", "d", "s").maxDeliveries shouldBe null
    }

    @Test
    fun `while the database is away the same message is tried again in place and those behind it are kept`() {
        var tries = 0
        val behind = Delivery(1)
        val first = Delivery(1)
        consumer {
            tries += 1
            if (tries < 3) throw IllegalStateException("wrapped", SQLTransientConnectionException("pool timed out"))
        }.process(first, listOf(behind))
        tries shouldBe 3
        first.answers shouldContainExactly listOf("in progress", "in progress", "ack")
        behind.answers shouldContainExactly listOf("in progress", "in progress")
    }

    @Test
    fun `a database that stays away longer than the hold falls back to the ordinary retries`() {
        val short = settings.copy(databaseHold = Duration.ZERO)
        answersAfter(1, consumer(short) { throw SQLException("terminating", "57P01") }) shouldBe listOf("again in PT1S")
    }

    @Test
    fun `an error of the statement itself is not taken for a missing database`() {
        var tries = 0
        val failing =
            consumer {
                tries += 1
                throw SQLException("violates a check", "23514")
            }
        answersAfter(1, failing) shouldBe listOf("again in PT1S")
        tries shouldBe 1
    }

    @Test
    fun `a handler that ends in an Error is retried and the consumer goes on`() {
        answersAfter(1, consumer { throw NoClassDefFoundError("gone") }) shouldBe listOf("again in PT1S")
    }

    @Test
    fun `an idempotency store that fails is a failed delivery, not a lost one`() {
        val broken =
            object : IdempotencyStore {
                override fun handled(id: String): Boolean = error("no table")

                override fun remember(id: String) = Unit
            }
        answersAfter(1, consumer(idempotency = broken) { }) shouldBe listOf("again in PT1S")
    }

    @Test
    fun `an id is remembered only after the handler returned`() {
        val store = InMemoryIdempotencyStore()
        var during: Boolean? = null
        answersAfter(1, consumer(idempotency = store) { during = store.handled("id-1") }) shouldBe listOf("ack")
        during shouldBe false
        store.handled("id-1") shouldBe true
    }

    @Test
    fun `with a delivery limit the give-up is told first, then the message ends`() {
        val told = mutableListOf<Long>()
        val limited = settings.copy(maxDeliveries = 2)
        val failing = consumer(limited, onGiveUp = { e, _ -> told += e.deliveries }) { error("no") }
        answersAfter(1, failing) shouldBe listOf("again in PT1S")
        answersAfter(2, failing) shouldBe listOf("term")
        told shouldContainExactly listOf(2L)
        meters.givenUp shouldContainExactly listOf("STREAM/test-service-cases")
    }

    @Test
    fun `a give-up that fails keeps the message`() {
        val limited = settings.copy(maxDeliveries = 2)
        val failing = consumer(limited, onGiveUp = { _, _ -> error("database away") }) { error("no") }
        answersAfter(2, failing) shouldBe listOf("again in PT5S")
        meters.givenUp shouldBe emptyList()
    }
}
