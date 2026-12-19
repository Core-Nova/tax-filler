package bg.taxfiller.notification

import bg.taxfiller.notification.crypto.HmacEmailEventSignature
import bg.taxfiller.notification.crypto.HmacPhoneHasher
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** AF21: the provider-neutral STOP webhook: signed like the e-mail events, replay-safe, only a keyed hash stored. */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.texts.events-secret=test-text-events-secret",
        "taxfiller.notification.email.address-hash-key=test-address-hash-key",
        "taxfiller.notification.texts.price-sms=0.0450",
        "taxfiller.notification.texts.price-viber=0.0300",
        "taxfiller.notification.texts.currency=EUR",
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class TextEventsTest {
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

    @Autowired lateinit var jdbc: JdbcClient

    private val hasher = HmacPhoneHasher(TEXT_HASH_KEY)

    // test-quality: synthetic numbers of an unassigned Bulgarian block, never a subscriber
    private fun phone() = "+3590000" + (10000 + (UUID.randomUUID().hashCode() and 0x7fff) % 89999).toString()

    private fun body(
        phone: String,
        type: String = "stop",
        eventId: String = "evt-" + UUID.randomUUID(),
    ): ByteArray = """{"eventId":"$eventId","type":"$type","phone":"$phone"}""".toByteArray()

    private fun sign(
        body: ByteArray,
        timestamp: String,
        secret: String = TEXT_SECRET,
    ): String = HexFormat.of().formatHex(HmacEmailEventSignature.sign(secret, timestamp, body))

    private fun post(
        body: ByteArray,
        timestamp: String = clock.now.toString(),
        signature: String? = sign(body, timestamp),
    ) = mvc.post("/v1/webhooks/text-events") {
        contentType = MediaType.APPLICATION_JSON
        content = body
        if (signature != null) header("X-Signature", signature)
        header("X-Timestamp", timestamp)
    }

    private fun stopped(phone: String): Boolean =
        jdbc
            .sql("select count(*) from text_stop where phone_hash = ?")
            .param(hasher.hash(phone))
            .query(Int::class.java)
            .single() > 0

    @Test
    fun `a signed STOP puts only the keyed hash of the number on the stop list`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        val phone = phone()
        post(body(phone)).andExpect { status { isAccepted() } }
        stopped(phone) shouldBe true
        jdbc
            .sql("select count(*) from text_stop where phone_hash = ?")
            .param(phone)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `a bad signature, another secret, no signature or an old time is refused`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        val phone = phone()
        val body = body(phone)
        post(body, signature = "00".repeat(32)).andExpect { status { isUnauthorized() } }
        post(body, signature = sign(body, clock.now.toString(), "another-secret")).andExpect { status { isUnauthorized() } }
        post(body, signature = null).andExpect { status { isUnauthorized() } }
        val old = clock.now.minus(Duration.ofMinutes(6)).toString()
        post(body, timestamp = old, signature = sign(body, old)).andExpect { status { isUnauthorized() } }
        stopped(phone) shouldBe false
    }

    @Test
    fun `a body over the limit is 413 before anything else is looked at`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        val big = ByteArray(65536 + 1) { 'a'.code.toByte() }
        post(big).andExpect {
            status { isPayloadTooLarge() }
            jsonPath("$.code") { value("payload_too_large") }
        }
        post(big, signature = null).andExpect { status { isPayloadTooLarge() } }
        val limit = body(phone()).let { it + ByteArray(65536 - it.size) { ' '.code.toByte() } }
        post(limit).andExpect { status { isAccepted() } }
    }

    @Test
    fun `START after STOP is acknowledged and ignored, the number stays stopped`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        val phone = phone()
        post(body(phone)).andExpect { status { isAccepted() } }
        stopped(phone) shouldBe true
        post(body(phone, type = "start")).andExpect { status { isAccepted() } }
        post(body(phone, type = "mystery")).andExpect { status { isAccepted() } }
        post(body(phone, type = "not valid!")).andExpect { status { isBadRequest() } }
        stopped(phone) shouldBe true
    }

    @Test
    fun `a replayed event does nothing, other types are ignored and a malformed body is 400`() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        val phone = phone()
        val first = body(phone, type = "delivered", eventId = "evt-replay-${UUID.randomUUID()}")
        post(first).andExpect { status { isAccepted() } }
        stopped(phone) shouldBe false
        val replay = String(first).replace("delivered", "stop").toByteArray()
        post(replay).andExpect { status { isAccepted() } }
        stopped(phone) shouldBe false
        post("""{"type":"stop"}""".toByteArray()).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_event") }
        }
    }
}

private const val TEXT_SECRET = "test-text-events-secret"
private const val TEXT_HASH_KEY = "test-address-hash-key"
