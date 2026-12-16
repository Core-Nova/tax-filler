package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.event.CaseMailListener
import bg.taxfiller.notification.model.CaseMailKind
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.TemplateLinter
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * N12, N13: the client's e-mails of the accountant network, from filing-service's `case.documents_requested` and
 * `case.awaiting_approval`: one mail per request or move however often the event comes, nothing while the flag is off
 * or for the client's own move, the address from the directory at send time and never in a log.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class CaseMailTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: CaseMailListener

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var messageLog: MessageLogRepository

    @Autowired lateinit var preferences: PreferenceRepository

    @Autowired lateinit var json: ObjectMapper

    @BeforeEach
    fun reset() {
        flags.on = true
        flags.off.clear()
        directory.real = null
    }

    @AfterEach
    fun restore() {
        directory.real = null
    }

    /** A client with a made-up `.test` address. */
    private fun client(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("client-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun addressOf(client: UUID): String = directory.points.getValue(client).email!!

    private fun payload(
        kind: CaseMailKind,
        taxpayer: UUID,
        actor: UUID = UUID.randomUUID(),
        id: UUID = UUID.randomUUID(),
        extra: Map<String, Any?> = mapOf("schemaVersion" to 1),
    ): ByteArray {
        val common =
            mapOf(
                "eventId" to id.toString(),
                "occurredAt" to "2026-12-16T10:00:00Z",
                "caseId" to UUID.randomUUID().toString(),
                "taxYear" to 2026,
                "taxpayerId" to taxpayer.toString(),
                "actorId" to actor.toString(),
            )
        val own =
            when (kind) {
                CaseMailKind.DOCUMENTS_REQUESTED -> mapOf("requestId" to id.toString(), "itemCount" to 2)
                CaseMailKind.AWAITING_APPROVAL -> mapOf("version" to 7)
            }
        return json.writeValueAsBytes(common + own + extra)
    }

    private fun deliver(
        kind: CaseMailKind,
        data: ByteArray,
        deliveries: Long = 1,
    ) = listener.onEvent(kind, Event(kind.subject, data, UUID.randomUUID().toString(), deliveries))

    @Test
    fun `only the two case events are consumed, each on its own durable`() {
        CaseMailKind.entries.map { it.subject } shouldContainExactlyInAnyOrder listOf("case.documents_requested", "case.awaiting_approval")
        CaseMailKind.entries.map { it.durable } shouldContainExactlyInAnyOrder
            listOf("notification-case-documents-requested", "notification-case-awaiting-approval")
    }

    @Test
    fun `a document request sends one mail to the client, however often the event comes`() {
        val client = client()
        val requestId = UUID.randomUUID()
        val data = payload(CaseMailKind.DOCUMENTS_REQUESTED, client, id = requestId)
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, data)
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, data, deliveries = 2)
        // the same request published twice (a relay retry with a new event id) is still the same message
        val republished = mapOf("schemaVersion" to 1, "eventId" to UUID.randomUUID().toString())
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, payload(CaseMailKind.DOCUMENTS_REQUESTED, client, id = requestId, extra = republished))

        val mail = email.to(addressOf(client)).single()
        mail.subject shouldBe "Счетоводителят ти поиска документи"
        mail.text shouldContain "http://localhost:8082/documents"
        val row = messageLog.find("documents_requested-$requestId")!!
        row.status shouldBe "sent"
        row.template shouldBe "documents_requested"
        row.recipientUserId shouldBe client
        row.reason shouldBe "case.documents_requested"
    }

    @Test
    fun `a return sent for approval sends one mail in the client's language with a link to the approval`() {
        val client = client()
        preferences.save(PreferenceEntity(client, "en", null, null), Instant.parse("2026-12-16T10:00:00Z"))
        val eventId = UUID.randomUUID()
        val data = payload(CaseMailKind.AWAITING_APPROVAL, client, id = eventId)
        deliver(CaseMailKind.AWAITING_APPROVAL, data)
        deliver(CaseMailKind.AWAITING_APPROVAL, data, deliveries = 2)

        val mail = email.to(addressOf(client)).single()
        mail.subject shouldBe "Your tax return is ready for your approval"
        mail.text shouldContain "http://localhost:8082/approval"
        messageLog.find("return_awaiting_approval-$eventId")!!.locale shouldBe "en"
    }

    @Test
    fun `the client's own move, a flag that is off and an account without an address send nothing`() {
        val client = client()
        deliver(CaseMailKind.AWAITING_APPROVAL, payload(CaseMailKind.AWAITING_APPROVAL, client, actor = client))

        flags.off.add(FeatureFlags.ACCOUNTANT_NETWORK_EMAIL)
        val requestId = UUID.randomUUID()
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, payload(CaseMailKind.DOCUMENTS_REQUESTED, client, id = requestId))
        messageLog.find("documents_requested-$requestId") shouldBe null
        email.to(addressOf(client)).shouldBeEmpty()

        flags.off.clear()
        val noAddressRequest = UUID.randomUUID()
        val before = email.sent.size
        val stranger = UUID.randomUUID()
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, payload(CaseMailKind.DOCUMENTS_REQUESTED, stranger, id = noAddressRequest))
        messageLog.find("documents_requested-$noAddressRequest") shouldBe null
        email.sent.size shouldBe before

        // the flag switched on later: the event delivered again now sends
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, payload(CaseMailKind.DOCUMENTS_REQUESTED, client, id = requestId))
        email.to(addressOf(client)) shouldHaveSize 1
    }

    @Test
    fun `identity away throws for a redelivery, and the next delivery sends once`() {
        val client = client()
        val data = payload(CaseMailKind.DOCUMENTS_REQUESTED, client)
        directory.real = RecipientDirectory { throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true) }
        shouldThrow<RecipientDirectoryUnavailableException> { deliver(CaseMailKind.DOCUMENTS_REQUESTED, data) }
        email.to(addressOf(client)).shouldBeEmpty()

        directory.real = null
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, data, deliveries = 2)
        email.to(addressOf(client)) shouldHaveSize 1
    }

    @Test
    fun `a newer schema version with unknown fields is read, a malformed event is dropped`() {
        val client = client()
        val newer = payload(CaseMailKind.AWAITING_APPROVAL, client, extra = mapOf("schemaVersion" to 2, "futureField" to "ignored"))
        deliver(CaseMailKind.AWAITING_APPROVAL, newer)
        email.to(addressOf(client)) shouldHaveSize 1

        deliver(CaseMailKind.AWAITING_APPROVAL, """{"eventId":"not-an-id"}""".toByteArray())
        deliver(CaseMailKind.DOCUMENTS_REQUESTED, "not json".toByteArray())
        email.to(addressOf(client)) shouldHaveSize 1
    }

    @Test
    fun `no address appears in the logs`() {
        val client = client()
        LogCapture().use { captured ->
            deliver(CaseMailKind.DOCUMENTS_REQUESTED, payload(CaseMailKind.DOCUMENTS_REQUESTED, client))
            deliver(CaseMailKind.AWAITING_APPROVAL, payload(CaseMailKind.AWAITING_APPROVAL, client))
            captured.text() shouldNotContain addressOf(client)
        }
        email.to(addressOf(client)) shouldHaveSize 2
    }
}

/** The two templates: a link only, both languages, transactional, and nothing about the documents or the return. */
class CaseMailTemplatesTest {
    private val linter = TemplateLinter(RealTemplates.repository.layout(), RealTemplates.renderer)
    private val link = "https://app.taxfiller.localhost/somewhere?x=1"

    @Test
    fun `each takes only a link, passes the lint and renders in bg and en without personal or tax data`() {
        listOf("documents_requested", "return_awaiting_approval").forEach { name ->
            val template = RealTemplates.repository.find(name)!!
            template.params.keys shouldBe setOf("link")
            template.category.optional shouldBe false
            linter.lint(template) shouldBe emptyList()
            TemplateLocale.entries.forEach { locale ->
                val out = RealTemplates.renderer.render(template, locale, RealTemplates.validator.validate(template, mapOf("link" to link)))
                out.html shouldContain "href=\"$link\""
                out.text shouldContain link
                listOf(out.subject, out.html, out.text).forEach(::assertClean)
            }
            RealTemplates.renderer
                .render(template, TemplateLocale.BG, RealTemplates.validator.validate(template, mapOf("link" to link)))
                .text shouldNotContain "!"
        }
    }

    private fun assertClean(text: String) {
        listOf("{{", "@", "€", "лв", "EGN", "ЕГН", "salary", "заплата", "employer", "работодател").forEach { text shouldNotContain it }
    }
}
