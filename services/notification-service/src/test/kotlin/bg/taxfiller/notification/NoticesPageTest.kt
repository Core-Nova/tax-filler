package bg.taxfiller.notification

import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeCommand
import bg.taxfiller.notification.model.NoticeRefusal
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.service.NoticeRequestService
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.core.io.DefaultResourceLoader
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.util.UUID

/**
 * AF61: `GET /v1/notifications/sent` and `/catalogue` (the portal's Notifications page), behind `portal.notices_page`;
 * and the audience of the nine new keys at dispatch.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class NoticesPageTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val PAGE = FeatureFlags.NOTICES_PAGE
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var requests: NoticeRequestService

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var metrics: FakeMetrics

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    private val catalogue = ClasspathCatalogueRepository(DefaultResourceLoader(), CatalogueYamlMapper()).catalogue()

    private val firm = UUID.randomUUID()

    @BeforeEach
    fun on() {
        flags.on = true
        flags.off.clear()
        clock.now = Instant.parse("2026-12-09T10:00:00Z")
    }

    @AfterEach
    fun drain() {
        flags.off.clear()
        jdbc.sql("update notification_delivery set status = 'skipped' where status in ('scheduled', 'retrying', 'sending')").update()
    }

    private fun bearer(sub: UUID) = "Bearer ${tokens.user(sub.toString())}"

    private fun send(
        key: String,
        recipient: UUID,
        refs: Map<String, String> = emptyMap(),
        declared: String? = null,
        firmId: UUID = firm,
    ): UUID {
        val event = UUID.randomUUID()
        requests.handle(NoticeCommand(event, firmId, key, listOf(recipient.toString()), refs, declared))
        return event
    }

    @Test
    fun `sent groups the rows of a command into one item with its channels, the app path and no text or address`() {
        val me = UUID.randomUUID()
        directory.points[me] = ContactPoints("person-${me.toString().take(8)}@example.test", null)
        val request = UUID.randomUUID()
        val event = send("work.request.item_rejected", me, mapOf("requestId" to request.toString()))
        jdbc.sql("update notification_delivery set status = 'sent' where event_id = ? and channel = 'in_app'").param(event).update()
        val body =
            mvc
                .get("/v1/notifications/sent") { header("Authorization", bearer(me)) }
                .andExpect {
                    status { isOk() }
                    jsonPath("$.items.length()") { value(1) }
                    jsonPath("$.items[0].eventId") { value(event.toString()) }
                    jsonPath("$.items[0].eventKey") { value("work.request.item_rejected") }
                    jsonPath("$.items[0].at") { exists() }
                    jsonPath("$.items[0].readAt") { doesNotExist() }
                    jsonPath("$.items[0].inboxItemId") { exists() }
                    jsonPath("$.items[0].link") { value("/portal/requests/$request") }
                    jsonPath("$.items[0].channels.length()") { value(3) }
                    jsonPath("$.items[0].channels[?(@.channel == 'in_app')].status") { value("sent") }
                    jsonPath("$.items[0].channels[?(@.channel == 'email')].status") { value("scheduled") }
                }.andReturn()
                .response.contentAsString
        body shouldNotContain "example.test"
        body shouldNotContain "title"
        body shouldNotContain "body"
    }

    @Test
    fun `reading the in-app copy shows in sent, and another account sees nothing of it`() {
        val me = UUID.randomUUID()
        val event = send("billing.invoice.issued", me, mapOf("invoiceId" to UUID.randomUUID().toString()))
        jdbc.sql("update notification_delivery set status = 'sent' where event_id = ? and channel = 'in_app'").param(event).update()
        val id =
            jdbc
                .sql(
                    "select id from notification_delivery where event_id = ? and channel = 'in_app'",
                ).param(event)
                .query(UUID::class.java)
                .single()
        mvc.post("/v1/notifications/inbox/$id/read") { header("Authorization", bearer(me)) }.andExpect { status { isNoContent() } }
        mvc.get("/v1/notifications/sent") { header("Authorization", bearer(me)) }.andExpect {
            jsonPath("$.items[0].readAt") { exists() }
            jsonPath("$.items[0].inboxItemId") { value(id.toString()) }
        }
        mvc.get("/v1/notifications/sent") { header("Authorization", bearer(UUID.randomUUID())) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(0) }
        }
    }

    @Test
    fun `a notice without an in-app delivery has no inbox item and no read state`() {
        val me = UUID.randomUUID()
        val event = send("billing.invoice.issued", me, mapOf("invoiceId" to UUID.randomUUID().toString()))
        jdbc.sql("delete from notification_delivery where event_id = ? and channel = 'in_app'").param(event).update()
        mvc.get("/v1/notifications/sent") { header("Authorization", bearer(me)) }.andExpect {
            status { isOk() }
            jsonPath("$.items[0].eventId") { value(event.toString()) }
            jsonPath("$.items[0].inboxItemId") { doesNotExist() }
            jsonPath("$.items[0].readAt") { doesNotExist() }
        }
    }

    @Test
    fun `sent is newest first and pages by before, with the limit bounded`() {
        val me = UUID.randomUUID()
        val events =
            (1..3).map {
                clock.now = clock.now.plusSeconds(60)
                send("work.request.missing", me, mapOf("requestId" to UUID.randomUUID().toString()))
            }
        val first =
            mvc
                .get("/v1/notifications/sent?limit=2") { header("Authorization", bearer(me)) }
                .andExpect {
                    jsonPath("$.items.length()") { value(2) }
                    jsonPath("$.items[0].eventId") { value(events[2].toString()) }
                    jsonPath("$.items[1].eventId") { value(events[1].toString()) }
                }.andReturn()
                .response.contentAsString
        val before = Regex("\"at\":\"([^\"]+)\"").findAll(first).last().groupValues[1]
        mvc.get("/v1/notifications/sent?limit=2&before=$before") { header("Authorization", bearer(me)) }.andExpect {
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].eventId") { value(events[0].toString()) }
        }
        mvc.get("/v1/notifications/sent?limit=100000") { header("Authorization", bearer(me)) }.andExpect {
            jsonPath("$.items.length()") { value(3) }
        }
        mvc.get("/v1/notifications/sent?before=yesterday") { header("Authorization", bearer(me)) }.andExpect {
            status { isBadRequest() }
            jsonPath("$.errors[0].field") { value("before") }
        }
    }

    @Test
    fun `an account's own notice is listed with its path and no firm`() {
        val me = UUID.randomUUID()
        send("case.refund_due", me, firmId = NoticeCommand.NO_FIRM)
        mvc.get("/v1/notifications/sent") { header("Authorization", bearer(me)) }.andExpect {
            jsonPath("$.items[0].eventKey") { value("case.refund_due") }
            jsonPath("$.items[0].link") { value("/return") }
        }
    }

    private fun catalogue(
        query: String,
        sub: UUID,
    ): Map<String, JsonNode> {
        val body =
            mvc
                .get("/v1/notifications/catalogue?$query") { header("Authorization", bearer(sub)) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsByteArray
        return json.readTree(body)["keys"].associateBy { it["key"].asText() }
    }

    @Test
    fun `the catalogue lists the keys of the asked audience in the asked language and the SMS line only where a text channel exists`() {
        val keys = catalogue("audience=contact&locale=en", UUID.randomUUID())
        val invoice = keys.getValue("billing.invoice.issued")
        invoice["title"].asText() shouldBe "You have a new invoice"
        invoice["label"].asText() shouldBe "New invoice"
        invoice["body"].asText() shouldNotContain "{"
        invoice["channels"]["defaults"]["email"].asBoolean() shouldBe true
        invoice["channels"]["defaults"]["push"].asBoolean() shouldBe false
        (invoice["smsText"] == null || invoice["smsText"].isNull) shouldBe true
        val filed = keys.getValue("work.return.filed")
        filed["channels"]["defaults"]["viber"].asBoolean() shouldBe false
        filed["smsText"].asText() shouldStartWith "New message from your accountant: "
        filed["smsText"].asText() shouldNotContain "{{"
        // member keys, among them the compliance keys, and account keys are not in a contact's list
        for (key in listOf("compliance.aml.rereview_due", "practice.lead.self_signup", "conversation.mention", "case.tax_to_pay")) {
            keys.containsKey(key) shouldBe false
        }
        keys.keys.all { catalogue.find(it)!!.audience == Audience.CONTACT } shouldBe true
    }

    @Test
    fun `the account audience lists the account keys in Bulgarian by default`() {
        val keys = catalogue("audience=account", UUID.randomUUID())
        keys.getValue("case.tax_to_pay")["title"].asText() shouldBe "Декларацията е подадена"
        keys.getValue("case.tax_to_pay")["channels"]["defaults"]["viber"].asBoolean() shouldBe false
        (keys.getValue("case.refund_due")["smsText"]?.isNull ?: true) shouldBe true
        keys.containsKey("work.request.sent") shouldBe false
        keys.keys.all { catalogue.find(it)!!.audience == Audience.ACCOUNT } shouldBe true
    }

    @Test
    fun `the member audience, an unknown audience or language and a missing audience are 400`() {
        val me = UUID.randomUUID()
        for (query in listOf("audience=member", "audience=staff", "audience=contact&locale=de")) {
            mvc.get("/v1/notifications/catalogue?$query") { header("Authorization", bearer(me)) }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("validation_failed") }
            }
        }
        mvc.get("/v1/notifications/catalogue") { header("Authorization", bearer(me)) }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `no token is 401 and a delegate is refused on both routes`() {
        val client = UUID.randomUUID()
        val delegated = tokens.delegated(client.toString(), UUID.randomUUID().toString(), setOf("case:read"), setOf(2026))
        for (route in listOf("sent", "catalogue?audience=contact")) {
            mvc.get("/v1/notifications/$route").andExpect { status { isUnauthorized() } }
            mvc.get("/v1/notifications/$route") { header("Authorization", "Bearer $delegated") }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("owner_in_person_required") }
            }
        }
    }

    @Test
    fun `with portal notices page off both routes are 404 before the access check, and the other routes answer as before`() {
        flags.off += PAGE
        val me = UUID.randomUUID()
        for (route in listOf("sent", "catalogue?audience=contact")) {
            mvc.get("/v1/notifications/$route") { header("Authorization", bearer(me)) }.andExpect { status { isNotFound() } }
            mvc
                .get("/v1/notifications/$route") {
                    header("Authorization", "Bearer ${tokens.delegated(me.toString(), "x", setOf("case:read"), setOf(2026))}")
                }.andExpect { status { isNotFound() } }
        }
        mvc.get("/v1/notifications/inbox") { header("Authorization", bearer(me)) }.andExpect { status { isOk() } }
        mvc.get("/v1/notifications/preferences") { header("Authorization", bearer(me)) }.andExpect { status { isOk() } }
    }

    @Test
    fun `a new contact key declared for firm members is refused, one declared for contacts is planned (V27)`() {
        val me = UUID.randomUUID()
        val before = metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH)
        val refused = send("practice.proposal.to_sign", me, mapOf("proposalId" to UUID.randomUUID().toString()), declared = "member")
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(refused)
            .query(Int::class.java)
            .single() shouldBe 0
        metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH) shouldBe before + 1
        val sent = send("practice.proposal.to_sign", me, mapOf("proposalId" to UUID.randomUUID().toString()), declared = "contact")
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(sent)
            .query(Int::class.java)
            .single() shouldBe 3
    }

    @Test
    fun `the member key practice lead self signup is refused for contacts and the account keys only as account events`() {
        val me = UUID.randomUUID()
        val before = metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH)
        val lead = send("practice.lead.self_signup", me, mapOf("clientId" to UUID.randomUUID().toString()), declared = "contact")
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(lead)
            .query(Int::class.java)
            .single() shouldBe 0
        metrics.refusedCount(NoticeRefusal.AUDIENCE_MISMATCH) shouldBe before + 1
        val wrong = send("case.tax_to_pay", me)
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(wrong)
            .query(Int::class.java)
            .single() shouldBe 0
        val own = send("case.tax_to_pay", me, firmId = NoticeCommand.NO_FIRM)
        jdbc
            .sql("select count(*) from notification_delivery where event_id = ?")
            .param(own)
            .query(Int::class.java)
            .single() shouldBe 3
    }
}
