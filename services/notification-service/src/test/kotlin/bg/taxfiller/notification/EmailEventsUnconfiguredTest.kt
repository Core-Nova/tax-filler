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
import java.util.HexFormat

/** U12: without a configured secret the webhook refuses every call, whatever secret signed it. */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class EmailEventsUnconfiguredTest {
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
    fun `refused when no secret is configured`() {
        val body = """{"eventId":"e1","type":"hard_bounce","email":"a@example.test"}""".toByteArray()
        val timestamp = clock.now.toString()
        val signature = HexFormat.of().formatHex(HmacEmailEventSignature.sign("some-secret", timestamp, body))
        mvc
            .post("/v1/webhooks/email-events") {
                contentType = MediaType.APPLICATION_JSON
                content = body
                header("X-Signature", signature)
                header("X-Timestamp", timestamp)
            }.andExpect { status { isUnauthorized() } }
    }
}
