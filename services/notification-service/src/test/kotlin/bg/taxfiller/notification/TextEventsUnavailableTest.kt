package bg.taxfiller.notification

import bg.taxfiller.notification.crypto.HmacEmailEventSignature
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.util.HexFormat

/** AF21: without `NOTIFICATION_ADDRESS_HASH_KEY` a correctly signed text event is 503, nothing is stored. */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.texts.events-secret=test-text-events-secret",
        "taxfiller.notification.email.address-hash-key=",
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class TextEventsUnavailableTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var clock: MutableClock

    @Test
    fun `a signed event is 503 when no address hash key is configured, a bad signature is still 401`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        // test-quality: synthetic number of an unassigned Bulgarian block, never a subscriber
        val body = """{"eventId":"evt-unavailable","type":"stop","phone":"+359000012345"}""".toByteArray()
        val timestamp = clock.now.toString()
        val signature = HexFormat.of().formatHex(HmacEmailEventSignature.sign("test-text-events-secret", timestamp, body))
        mvc
            .post("/v1/webhooks/text-events") {
                contentType = MediaType.APPLICATION_JSON
                content = body
                header("X-Signature", signature)
                header("X-Timestamp", timestamp)
            }.andExpect {
                status { isServiceUnavailable() }
                jsonPath("$.code") { value("text_events_unavailable") }
            }
        mvc
            .post("/v1/webhooks/text-events") {
                contentType = MediaType.APPLICATION_JSON
                content = body
                header("X-Signature", "00".repeat(32))
                header("X-Timestamp", timestamp)
            }.andExpect { status { isUnauthorized() } }
    }
}
