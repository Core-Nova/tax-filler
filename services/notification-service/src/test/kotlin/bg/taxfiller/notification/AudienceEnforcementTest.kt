package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeRefusal
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.maps.shouldContainKey
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * V27 end to end through `notify.requested`: a restricted key (`compliance.aml.rereview_due`, members only) sent to
 * recipients declared as portal contacts, or without a declaration while strict mode is on, is refused, counted,
 * acknowledged and leaves no delivery record; with strict mode off it is sent and counted as would-refuse. Keys that are
 * not restricted behave as before.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class AudienceEnforcementTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val AML_KEY = "compliance.aml.rereview_due"
    }

    @Autowired lateinit var listener: NotifyRequestedListener

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var metrics: FakeMetrics

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun reset() {
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
        flags.on = true
        flags.off.clear()
    }

    @AfterEach
    fun drain() {
        flags.off.clear()
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    /** A recipient with a made-up `.test` address. */
    private fun person(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("person-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun send(
        key: String,
        recipient: UUID,
        declared: String?,
        refs: Map<String, String> = mapOf("amlFileId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString()),
    ): UUID {
        val eventId = UUID.randomUUID()
        val payload =
            mutableMapOf<String, Any?>(
                "schemaVersion" to 1,
                "eventId" to eventId.toString(),
                "occurredAt" to clock.now.toString(),
                "firmId" to firm.toString(),
                "actorId" to null,
                "eventKey" to key,
                "recipientIds" to listOf(recipient.toString()),
                "refs" to refs,
            )
        if (declared != null) payload["recipientAudience"] = declared
        listener.onEvent(Event("notify.requested", json.writeValueAsBytes(payload), eventId.toString(), 1))
        return eventId
    }

    private fun statuses(eventId: UUID): Map<String, String> =
        jdbc
            .sql("select channel, status from notification_delivery where event_id = ?")
            .param(eventId)
            .query { rs, _ -> rs.getString("channel") to rs.getString("status") }
            .list()
            .toMap()

    @Test
    fun `a compliance notice declared for firm members is sent`() {
        val member = person()
        val event = send(AML_KEY, member, "member")
        statuses(event) shouldContainKey "in_app"
        email.to(directory.points.getValue(member).email!!) shouldHaveSize 1
    }

    @Test
    fun `a compliance notice addressed to portal contacts is refused, counted and nothing is recorded or sent`() {
        val contact = person()
        val before = metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH)
        val captured = LogCapture()
        val event = captured.use { send(AML_KEY, contact, "contact") }
        statuses(event) shouldBe emptyMap()
        email.to(directory.points.getValue(contact).email!!).shouldBeEmpty()
        metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH) shouldBe before + 1
        captured.text() shouldContain "reason=audience_mismatch"
        captured.text() shouldNotContain contact.toString()
        captured.text() shouldNotContain "example.test"
    }

    @Test
    fun `a compliance notice without a declaration is refused while strict mode is on`() {
        val member = person()
        val before = metrics.refusedCount(NoticeRefusal.AUDIENCE_UNDECLARED)
        val event = send(AML_KEY, member, null)
        statuses(event) shouldBe emptyMap()
        metrics.refusedCount(NoticeRefusal.AUDIENCE_UNDECLARED) shouldBe before + 1
    }

    @Test
    fun `with strict mode off a compliance notice without a declaration is sent as today and counted as would refuse`() {
        flags.off += FeatureFlags.AUDIENCE_STRICT
        val member = person()
        val before = metrics.wouldRefuseCount(NoticeRefusal.AUDIENCE_UNDECLARED)
        val event = send(AML_KEY, member, null)
        statuses(event) shouldContainKey "in_app"
        metrics.wouldRefuseCount(NoticeRefusal.AUDIENCE_UNDECLARED) shouldBe before + 1
        // the declared mismatch is refused whatever the flag says
        statuses(send(AML_KEY, person(), "contact")) shouldBe emptyMap()
    }

    @Test
    fun `a key that is not restricted is sent without a declaration, and refused when it declares the other audience`() {
        val refs = mapOf("requestId" to UUID.randomUUID().toString(), "clientId" to UUID.randomUUID().toString())
        statuses(send("work.request.reminder", person(), null, refs)) shouldContainKey "in_app"
        statuses(send("work.request.reminder", person(), "contact", refs)) shouldContainKey "in_app"
        statuses(send("work.request.reminder", person(), "member", refs)) shouldBe emptyMap()
    }
}
