package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.event.DraftExpiryMailListener
import bg.taxfiller.notification.model.DraftExpiryMail
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.UUID

/**
 * V17: filing-service's `case.draft_expiring` becomes one `draft_deletion_warning` mail to the owner however often the
 * event comes, in the owner's language, with the day and a link to the return; no address, nothing; identity away, the
 * event is delivered again. Addresses are made-up `.test` ones.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class DraftExpiryMailTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var listener: DraftExpiryMailListener

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var email: CapturingEmailSender

    @Autowired lateinit var messageLog: MessageLogRepository

    @Autowired lateinit var preferences: PreferenceRepository

    @Autowired lateinit var json: ObjectMapper

    @AfterEach
    fun restore() {
        directory.real = null
    }

    private fun owner(): UUID {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("owner-${id.toString().take(8)}@example.test", null)
        return id
    }

    private fun addressOf(owner: UUID): String = directory.points.getValue(owner).email!!

    private fun payload(
        owner: UUID,
        eventId: UUID = UUID.randomUUID(),
        extra: Map<String, Any?> = mapOf("schemaVersion" to 1),
    ): ByteArray =
        json.writeValueAsBytes(
            mapOf(
                "eventId" to eventId.toString(),
                "occurredAt" to "2027-02-01T09:00:00Z",
                "caseId" to UUID.randomUUID().toString(),
                "taxYear" to 2026,
                "taxpayerId" to owner.toString(),
                "deleteOn" to "2027-03-03",
            ) + extra,
        )

    private fun deliver(
        data: ByteArray,
        deliveries: Long = 1,
    ) = listener.onEvent(Event(DraftExpiryMail.SUBJECT, data, UUID.randomUUID().toString(), deliveries))

    @Test
    fun `one warning per event, with the day and the return link, however often it comes`() {
        val owner = owner()
        val eventId = UUID.randomUUID()
        deliver(payload(owner, eventId))
        deliver(payload(owner, eventId), deliveries = 2)

        val mail = email.to(addressOf(owner)).single()
        mail.subject shouldBe "Недовършената ти декларация ще бъде изтрита"
        mail.text shouldContain "03.03.2027"
        mail.text shouldContain "http://localhost:8082/return"
        val row = messageLog.find("draft_deletion_warning-$eventId")!!
        row.template shouldBe "draft_deletion_warning"
        row.reason shouldBe "case.draft_expiring"
        row.recipientUserId shouldBe owner
    }

    @Test
    fun `the owner's language is used, and an account without an address gets nothing`() {
        val owner = owner()
        preferences.save(PreferenceEntity(owner, "en", null, null), Instant.parse("2027-02-01T09:00:00Z"))
        deliver(payload(owner))
        email.to(addressOf(owner)).single().subject shouldBe "Your unfinished return will be deleted"

        val stranger = UUID.randomUUID()
        val eventId = UUID.randomUUID()
        deliver(payload(stranger, eventId))
        messageLog.find("draft_deletion_warning-$eventId") shouldBe null
    }

    @Test
    fun `identity away throws for a redelivery, a malformed event is dropped, a newer version is read`() {
        val owner = owner()
        val data = payload(owner)
        directory.real = RecipientDirectory { throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true) }
        shouldThrow<RecipientDirectoryUnavailableException> { deliver(data) }
        email.to(addressOf(owner)).shouldBeEmpty()
        directory.real = null
        deliver(data, deliveries = 2)
        email.to(addressOf(owner)) shouldHaveSize 1

        deliver("""{"eventId":"not-a-uuid"}""".toByteArray())
        val other = owner()
        deliver(payload(other, extra = mapOf("schemaVersion" to 2, "futureField" to "ignored")))
        email.to(addressOf(other)) shouldHaveSize 1
    }
}
