package bg.taxfiller.messaging

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.concurrent.ConcurrentLinkedQueue

/** Runs against the real NATS from `pnpm infra:up`, with a throwaway stream. */
class PublisherTest {
    private val tag = "p" + System.nanoTime().toString(36)
    private val stream = tag.uppercase()
    private val subject = "$tag.thing"

    @Test
    fun `publishes with the message id, creates the stream with the given retention, and drops a repeated id`() {
        val spec = StreamSpec(stream, listOf("$tag.>"), Duration.ofHours(24))
        val received = ConcurrentLinkedQueue<String>()
        JetStreamCommandPublisher("nats://localhost:4222", "publisher-test", spec).use { publisher ->
            val nc = Bus.connect("nats://localhost:4222", "publisher-test-consumer")
            try {
                publisher.publish(subject, "id-one-aaaa", "first".toByteArray())
                publisher.publish(subject, "id-one-aaaa", "first again".toByteArray())
                publisher.publish(subject, "id-two-bbbb", "second".toByteArray())
                nc
                    .jetStreamManagement()
                    .getStreamInfo(stream)
                    .configuration.maxAge shouldBe Duration.ofHours(24)

                val consumer =
                    DurableConsumer(
                        nc,
                        ConsumerSettings(stream, "c-$tag", subject),
                    ) { received.add(String(it.data) + "@" + it.messageId) }.start()
                // test-quality: allow-sleep polls a real NATS consumer
                repeat(40) { if (received.size < 2) Thread.sleep(100) }
                consumer.close()
                received.toList().shouldContainExactly("first@id-one-aaaa", "second@id-two-bbbb")
            } finally {
                runCatching { nc.jetStreamManagement().deleteStream(stream) }
                nc.close()
            }
        }
    }

    @Test
    fun `does not connect until the first publish`() {
        // an address nobody listens on: constructing and closing must not throw
        JetStreamCommandPublisher("nats://localhost:1", "never", StreamSpec("NOPE", listOf("nope.>"), Duration.ofHours(1))).close()
    }
}
