package bg.taxfiller.admin.contract

import bg.taxfiller.admin.event.NatsFlagChangePublisher
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.FlagsChanged
import bg.taxfiller.messaging.FlagsContract
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** TP05: the event admin-service publishes after a flag change, built by its own publisher, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    private val published = mutableListOf<Triple<String, String, String>>()
    private val bus =
        object : CommandPublisher {
            override fun publish(
                subject: String,
                messageId: String,
                data: ByteArray,
            ) {
                published += Triple(subject, messageId, String(data))
            }
        }

    @Test
    fun `the flags changed event matches the catalogue`() {
        val executor = Executors.newSingleThreadExecutor()
        NatsFlagChangePublisher(bus, ObjectMapper(), executor).use { it.publish(FlagsChanged("firm.live_chat", "prod", 7)) }
        executor.awaitTermination(TIMEOUT_SECONDS, TimeUnit.SECONDS) shouldBe true
        published.map { it.first } shouldBe listOf(FlagsContract.CHANGED)
        published.single().second shouldBe "flags-prod-7"
        published.forEach { (subject, _, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("flags.changed", """{"flagKey":1}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("admin.nothing", "{}").single() shouldBe "admin.nothing is not a channel of the catalogue"
    }

    private companion object {
        const val TIMEOUT_SECONDS = 5L
    }
}
