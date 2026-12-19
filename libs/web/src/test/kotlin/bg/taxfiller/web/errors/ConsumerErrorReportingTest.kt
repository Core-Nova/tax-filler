package bg.taxfiller.web.errors

import bg.taxfiller.messaging.DeliveryFailure
import bg.taxfiller.messaging.DeliveryFailures
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.util.concurrent.atomic.AtomicBoolean

/** OP01c: a failed NATS delivery is reported through libs/web's reporter with the safe context only, or not at all. */
class ConsumerErrorReportingTest {
    private val stub = StubStore()
    private val json = jacksonObjectMapper()
    private val flag = AtomicBoolean(true)

    private val runner =
        ApplicationContextRunner()
            .withConfiguration(
                AutoConfigurations.of(ErrorReportingAutoConfiguration::class.java, DeliveryFailureAutoConfiguration::class.java),
            ).withBean(ErrorReportingSwitch::class.java, { ErrorReportingSwitch { flag.get() } })
            .withPropertyValues("spring.application.name=test-service")

    @AfterEach
    fun stop() {
        DeliveryFailures.install(null)
        stub.close()
    }

    private fun failure() = DeliveryFailure(DeliveryFailure.CONSUMER, "test-service-cases", "case.created.v1", 2)

    private fun event(): JsonNode = json.readTree((stub.next() ?: error("nothing was sent")).body)

    @Test
    fun `a failed delivery is one event of kind consumer with only service, consumer, subject and delivery count`() {
        runner.withPropertyValues("taxfiller.error-tracking.dsn=${stub.dsn()}").run {
            DeliveryFailures.failed(Synthetic.leakyError(), failure())

            val event = event()
            assertEquals(mapOf("service" to "test-service", "kind" to "consumer"), json.convertValue(event["tags"], Map::class.java))
            assertEquals(
                mapOf("source" to "consumer", "name" to "test-service-cases", "subject" to "case.created.v1", "attempt" to 2),
                json.convertValue(event["extra"], Map::class.java),
            )
            assertEquals(1, stub.received.size + 1, "exactly one event for one failed delivery")
        }
    }

    @Test
    fun `nothing of the personal values in the error leaves the process`() {
        runner.withPropertyValues("taxfiller.error-tracking.dsn=${stub.dsn()}").run {
            DeliveryFailures.failed(Synthetic.leakyError(), failure())

            val body = (stub.next() ?: error("nothing was sent")).body
            for (value in Synthetic.PERSONAL) assertFalse(body.contains(value), "the report holds a personal value")
        }
    }

    @Test
    fun `with the flag off nothing is sent`() {
        flag.set(false)
        runner.withPropertyValues("taxfiller.error-tracking.dsn=${stub.dsn()}").run {
            DeliveryFailures.failed(IllegalStateException("boom"), failure())

            assertNull(stub.next(1))
        }
    }

    @Test
    fun `without a DSN no hook is installed and nothing is sent`() {
        runner.run { context ->
            assertFalse(context.containsBean("deliveryFailureHook"))
            DeliveryFailures.failed(IllegalStateException("boom"), failure())

            assertNull(stub.next(1))
        }
    }

    @Test
    fun `the hook is removed when the application context closes`() {
        runner.withPropertyValues("taxfiller.error-tracking.dsn=${stub.dsn()}").run { }

        DeliveryFailures.failed(IllegalStateException("boom"), failure())

        assertNull(stub.next(1))
    }
}
