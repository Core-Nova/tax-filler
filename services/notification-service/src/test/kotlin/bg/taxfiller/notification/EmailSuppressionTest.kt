package bg.taxfiller.notification

import bg.taxfiller.notification.crypto.HmacAddressHasher
import bg.taxfiller.notification.crypto.HmacEmailEventSignature
import bg.taxfiller.notification.model.EmailRequest
import bg.taxfiller.notification.service.EmailDispatchService
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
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
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** U12: the provider-neutral webhook, the suppression list and the sender's check of it. */
@SpringBootTest(
    properties = [
        "taxfiller.notification.nats.enabled=false",
        "taxfiller.notification.email.events-secret=$SECRET",
        "taxfiller.notification.email.address-hash-key=$HASH_KEY",
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class EmailSuppressionTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var dispatch: EmailDispatchService

    @Autowired lateinit var sender: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var jdbc: JdbcClient

    private val hasher = HmacAddressHasher(HASH_KEY)

    @BeforeEach
    fun reset() {
        flags.on = true
    }

    private fun address() = "suppress-${UUID.randomUUID()}@example.test"

    private fun body(
        type: String,
        email: String,
        eventId: String = "evt-" + UUID.randomUUID(),
        providerMessageId: String? = null,
    ): ByteArray {
        val provider = providerMessageId?.let { ""","providerMessageId":"$it"""" }.orEmpty()
        return """{"eventId":"$eventId","type":"$type","email":"$email"$provider}""".toByteArray()
    }

    private fun sign(
        body: ByteArray,
        timestamp: String = clock.now.toString(),
        secret: String = SECRET,
    ): String = HexFormat.of().formatHex(HmacEmailEventSignature.sign(secret, timestamp, body))

    private fun post(
        body: ByteArray,
        signature: String? = sign(body),
        timestamp: String? = clock.now.toString(),
    ) = mvc.post("/v1/webhooks/email-events") {
        contentType = MediaType.APPLICATION_JSON
        content = body
        if (signature != null) header("X-Signature", signature)
        if (timestamp != null) header("X-Timestamp", timestamp)
    }

    private fun suppressed(address: String): String? =
        jdbc
            .sql("select reason from email_suppression where address_hash = ?")
            .param(hasher.hash(address))
            .query(String::class.java)
            .optional()
            .orElse(null)

    private fun send(
        address: String,
        template: String = "verify_email",
        userId: UUID = UUID.randomUUID(),
    ): String {
        val id = "msg-" + UUID.randomUUID()
        dispatch.handle(
            EmailRequest(id, template, "bg", userId, address, RealTemplates.repository.find(template)!!.sampleParams(), "test"),
        )
        return jdbc
            .sql("select status from message_log where message_id = ?")
            .param(id)
            .query(String::class.java)
            .single()
    }

    @Test
    fun `a hard bounce suppresses the address and only a keyed hash is stored`() {
        val address = address()
        post(body("hard_bounce", address)).andExpect { status { isAccepted() } }
        suppressed(address) shouldBe "hard_bounce"
        val everything =
            jdbc
                .sql("select * from email_suppression")
                .query { rs, _ -> rs.getString("address_hash") }
                .list()
                .joinToString()
        everything shouldNotContain address.substringBefore('@')
        suppressed(address.uppercase()) shouldBe "hard_bounce"
    }

    @Test
    fun `a complaint suppresses and a soft bounce or an unknown type does not`() {
        val complained = address()
        val soft = address()
        val delivered = address()
        post(body("complaint", complained)).andExpect { status { isAccepted() } }
        post(body("soft_bounce", soft)).andExpect { status { isAccepted() } }
        post(body("delivered", delivered)).andExpect { status { isAccepted() } }
        suppressed(complained) shouldBe "complaint"
        suppressed(soft) shouldBe null
        suppressed(delivered) shouldBe null
    }

    @Test
    fun `a repeat of an event id does nothing`() {
        val address = address()
        val event = body("hard_bounce", address, eventId = "replay-" + UUID.randomUUID())
        post(event).andExpect { status { isAccepted() } }
        jdbc.sql("delete from email_suppression where address_hash = ?").param(hasher.hash(address)).update()
        post(event).andExpect { status { isAccepted() } }
        suppressed(address) shouldBe null
    }

    @Test
    fun `a hard bounce is not downgraded by a later complaint`() {
        val address = address()
        post(body("hard_bounce", address)).andExpect { status { isAccepted() } }
        post(body("complaint", address)).andExpect { status { isAccepted() } }
        suppressed(address) shouldBe "hard_bounce"
    }

    @Test
    fun `the webhook refuses a missing, wrong, altered or stale signature`() {
        val event = body("hard_bounce", address())
        post(event, signature = null).andExpect { status { isUnauthorized() } }
        post(event, signature = sign(event, secret = "another-secret")).andExpect { status { isUnauthorized() } }
        post(event, signature = "zz").andExpect { status { isUnauthorized() } }
        post(event, signature = sign(body("hard_bounce", address()))).andExpect { status { isUnauthorized() } }
        post(event, timestamp = null).andExpect { status { isUnauthorized() } }
        post(event, timestamp = "yesterday").andExpect { status { isUnauthorized() } }
        val stale = Instant.parse("2026-12-09T09:00:00Z").toString()
        post(event, signature = sign(event, timestamp = stale), timestamp = stale).andExpect {
            status { isUnauthorized() }
            jsonPath("$.code") { value("invalid_signature") }
        }
    }

    @Test
    fun `a signed but malformed or oversized event is refused`() {
        post("""{"eventId":"e1","type":"hard_bounce"}""".toByteArray()).andExpect { status { isBadRequest() } }
        post("not json".toByteArray()).andExpect { status { isBadRequest() } }
        post(body("hard_bounce", "no-at-sign")).andExpect { status { isBadRequest() } }
        post(ByteArray(70_000) { 'a'.code.toByte() }).andExpect { status { isPayloadTooLarge() } }
    }

    @Test
    fun `the sender does not write to a hard-bounced address and records the message as suppressed`() {
        val address = address()
        post(body("hard_bounce", address)).andExpect { status { isAccepted() } }
        send(address, "document_ready") shouldBe "suppressed"
        send(address, "welcome") shouldBe "suppressed"
        send(address, "verify_email") shouldBe "suppressed"
        send(address, "password_reset") shouldBe "suppressed"
        sender.to(address).shouldBeEmpty()
    }

    @Test
    fun `after a complaint only security mail still goes out`() {
        val address = address()
        post(body("complaint", address)).andExpect { status { isAccepted() } }
        val security = listOf("verify_email", "password_reset", "password_changed", "new_sign_in", "two_factor_changed")
        security.forEach { send(address, it, userId = UUID.randomUUID()) shouldBe "sent" }
        send(address, "document_ready") shouldBe "suppressed"
        send(address, "welcome") shouldBe "suppressed"
        sender.to(address) shouldHaveSize security.size
    }

    @Test
    fun `a soft bounce does not stop anything`() {
        val address = address()
        post(body("soft_bounce", address)).andExpect { status { isAccepted() } }
        send(address, "document_ready") shouldBe "sent"
    }

    @Test
    fun `with the flag off the list is kept but not applied`() {
        val address = address()
        post(body("hard_bounce", address)).andExpect { status { isAccepted() } }
        flags.on = false
        send(address, "document_ready") shouldBe "sent"
    }

    @Test
    fun `the account behind the provider message id is remembered and the address is never logged`() {
        val user = UUID.randomUUID()
        val address = address()
        val providerId = "<provider-" + UUID.randomUUID() + "@mail.test>"
        jdbc
            .sql(
                "insert into message_log (message_id, template, locale, recipient_user_id, status, provider_id, created_at, updated_at) " +
                    "values (?, 'welcome', 'bg', ?, 'sent', ?, now(), now())",
            ).params("m-" + UUID.randomUUID(), user, providerId)
            .update()
        LogCapture().use { logs ->
            post(body("hard_bounce", address, providerMessageId = providerId)).andExpect { status { isAccepted() } }
            send(address, "welcome") shouldBe "suppressed"
            logs.text() shouldNotContain address
            logs.text() shouldNotContain address.substringBefore('@')
        }
        jdbc
            .sql("select user_id from email_suppression where address_hash = ?")
            .param(hasher.hash(address))
            .query(UUID::class.java)
            .single() shouldBe user
    }
}

private const val SECRET = "test-events-secret"
private const val HASH_KEY = "test-address-hash-key"
