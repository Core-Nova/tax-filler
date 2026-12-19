package bg.taxfiller.messaging

import io.kotest.assertions.throwables.shouldNotThrowAny
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.nats.client.Connection
import io.nats.client.Message
import io.nats.client.impl.NatsJetStreamMetaData
import io.nats.client.impl.NatsMessage
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.lang.reflect.Proxy
import java.time.Duration

/**
 * OP01c: a handler that throws is reported once per failed delivery with the safe context only; a delivery that is
 * handled (acknowledged, skipped as a duplicate) is not. Runs without a NATS server: the message is a stand-in that
 * records how it was answered.
 */
class DeliveryFailureTest {
    private val settings = ConsumerSettings("STREAM", "test-service-cases", "case.created.v1", maxDeliveries = 3)

    private class Answers {
        val calls = mutableListOf<String>()
    }

    private fun message(
        deliveries: Int,
        answers: Answers,
    ): Message {
        // test-quality: synthetic marker string standing for personal data in a payload, to prove it is not reported
        val payload = """{"note":"payload-marker"}""".toByteArray()
        return JetStreamMessage("\$JS.ACK.STREAM.test-service-cases.$deliveries.1.1.1700000000000000000.0", payload, answers)
    }

    /** What the server delivers: a message whose reply subject carries the delivery count; it records how it is answered. */
    private class JetStreamMessage(
        replyTo: String,
        data: ByteArray,
        private val answers: Answers,
    ) : NatsMessage("case.created.v1", replyTo, data) {
        override fun isJetStream() = true

        override fun metaData(): NatsJetStreamMetaData = NatsJetStreamMetaData(this)

        override fun ackSync(timeout: Duration) {
            answers.calls.add("ackSync")
        }

        override fun term() {
            answers.calls.add("term")
        }

        override fun nakWithDelay(nakDelay: Duration) {
            answers.calls.add("nakWithDelay")
        }
    }

    private val reports = mutableListOf<Pair<Throwable, DeliveryFailure>>()

    @AfterEach
    fun uninstall() = DeliveryFailures.install(null)

    private fun consumer(
        idempotency: IdempotencyStore? = null,
        idOf: (Event) -> String? = { null },
        handler: (Event) -> Unit,
    ): DurableConsumer {
        DeliveryFailures.install { e, f -> reports += e to f }
        return DurableConsumer(noConnection(), settings, idempotency, idOf, { _, _ -> }, handler = handler)
    }

    private fun noConnection(): Connection =
        Proxy.newProxyInstance(Connection::class.java.classLoader, arrayOf(Connection::class.java)) { _, _, _ -> null } as Connection

    @Test
    fun `a handler that throws is reported once with consumer name, subject and delivery count, then retried as before`() {
        val answers = Answers()
        consumer { error("handler failed") }.process(message(2, answers))
        reports.map { it.second } shouldContainExactly listOf(DeliveryFailure("consumer", "test-service-cases", "case.created.v1", 2))
        reports.single().first.message shouldBe "handler failed"
        answers.calls shouldContainExactly listOf("nakWithDelay")
    }

    @Test
    fun `the last delivery is reported and then terminated`() {
        val answers = Answers()
        consumer { error("handler failed") }.process(message(3, answers))
        reports.single().second.attempt shouldBe 3
        answers.calls shouldContainExactly listOf("term")
    }

    @Test
    fun `nothing of the payload or the message id is in the report`() {
        consumer { error("handler failed") }.process(message(1, Answers()))
        reports
            .single()
            .second
            .toString()
            .contains("payload-marker") shouldBe false
    }

    @Test
    fun `a message the handler accepts is acknowledged and not reported`() {
        val answers = Answers()
        consumer { }.process(message(1, answers))
        reports shouldBe emptyList()
        answers.calls shouldContainExactly listOf("ackSync")
    }

    @Test
    fun `a duplicate that is skipped is not reported`() {
        val answers = Answers()
        val consumer = consumer(InMemoryIdempotencyStore(), { "same-key" }) { }
        consumer.process(message(1, answers))
        consumer.process(message(1, answers))
        reports shouldBe emptyList()
    }

    @Test
    fun `a reporter that throws changes nothing about how the message is answered`() {
        val answers = Answers()
        val consumer = consumer { error("handler failed") }
        DeliveryFailures.install { _, _ -> error("tracker away") }
        consumer.process(message(1, answers))
        answers.calls shouldContainExactly listOf("nakWithDelay")
    }

    @Test
    fun `without an installed reporter nothing happens`() {
        shouldNotThrowAny { DeliveryFailures.failed(IllegalStateException("x"), DeliveryFailure("consumer", "n", "s", 1)) }
    }
}
