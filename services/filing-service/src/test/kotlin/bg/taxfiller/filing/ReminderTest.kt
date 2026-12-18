package bg.taxfiller.filing

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.config.ReminderProperties
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.ReminderRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.service.ProposalIntake
import bg.taxfiller.filing.service.ReminderService
import bg.taxfiller.messaging.EmailRequested
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Takes the place of the NATS publisher: remembers what would have been asked of notification-service. */
class CapturingEmailRequester : EmailRequester {
    val sent = CopyOnWriteArrayList<EmailRequested>()
    var failing = false

    override fun request(command: EmailRequested): Boolean {
        if (failing) return false
        // the NOTIFY stream de-duplicates by message id: the same id twice is one mail
        if (sent.none { it.messageId == command.messageId }) sent.add(command)
        return true
    }
}

@TestConfiguration
class ReminderTestBeans {
    @Bean
    @Primary
    fun capturingEmails(): CapturingEmailRequester = CapturingEmailRequester()
}

class FakeClock(
    private var now: Instant,
) : Clock() {
    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId?): Clock = this

    override fun instant(): Instant = now

    fun advance(by: Duration) {
        now = now.plus(by)
    }
}

/** U08, U09: document and unfinished-return reminders, with a fake clock; messages hold a link only. */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.reminders.enabled=true",
        "taxfiller.filing.reminders.scheduler-enabled=false",
        "taxfiller.filing.reminders.public-base-url=https://app.taxfiller.localhost",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, ReminderTestBeans::class)
class ReminderTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var intake: ProposalIntake

    @Autowired lateinit var emails: CapturingEmailRequester

    @Autowired lateinit var repository: ReminderRepository

    @Autowired lateinit var details: TaxpayerDetailsRepository

    private val props = ReminderProperties(enabled = true, publicBaseUrl = "https://app.taxfiller.localhost")
    private val start = Instant.parse("2026-12-01T09:00:00Z")
    private lateinit var clock: FakeClock
    private lateinit var service: ReminderService

    @BeforeEach
    fun fresh() {
        emails.sent.clear()
        emails.failing = false
        clock = FakeClock(start)
        service = ReminderService(repository, details, emails, props, clock)
    }

    private fun withEmail(owner: String): TaxCase {
        val case = newCase(owner)
        jdbc
            .sql("insert into taxpayer_details (case_id, email, updated_by) values (?, ?, ?)")
            .params(case.id, "${UUID.randomUUID()}@example.com", UUID.fromString(owner))
            .update()
        return case
    }

    private fun idleSince(
        case: TaxCase,
        at: Instant,
    ) {
        jdbc.sql("update tax_case set updated_at = ? where id = ?").params(Timestamp.from(at), case.id).update()
    }

    private fun mine(owner: String) = emails.sent.filter { it.recipient.userId.toString() == owner }

    @Test
    fun `a document waiting asks once an hour per person, with a link and nothing else`() {
        val owner = user()
        val case = withEmail(owner)
        val uid = UUID.fromString(owner)
        service.documentWaiting(case.id, uid, UUID.randomUUID()) shouldBe true
        service.documentWaiting(case.id, uid, UUID.randomUUID()) shouldBe false
        clock.advance(Duration.ofMinutes(59))
        service.documentWaiting(case.id, uid, UUID.randomUUID()) shouldBe false
        clock.advance(Duration.ofMinutes(2))
        service.documentWaiting(case.id, uid, UUID.randomUUID()) shouldBe true
        val sent = mine(owner)
        sent shouldHaveSize 2
        sent.forEach {
            it.template shouldBe "document_ready"
            it.params.keys shouldBe setOf("link")
            it.params.getValue("link") shouldStartWith "https://app.taxfiller.localhost/"
            it.reason shouldNotContain "@"
        }
    }

    @Test
    fun `a case without a contact address gets no mail and keeps no claim`() {
        val owner = user()
        val case = newCase(owner)
        service.documentWaiting(case.id, UUID.fromString(owner), UUID.randomUUID()) shouldBe false
        emails.sent shouldHaveSize 0
    }

    @Test
    fun `a failed publish is released so the next try asks again`() {
        val owner = user()
        val case = withEmail(owner)
        emails.failing = true
        service.documentWaiting(case.id, UUID.fromString(owner), UUID.randomUUID()) shouldBe false
        emails.failing = false
        service.documentWaiting(case.id, UUID.fromString(owner), UUID.randomUUID()) shouldBe true
    }

    @Test
    fun `a document extracted event asks for the mail once even when another document follows`() {
        val owner = user()
        val case = withEmail(owner)
        intake.handle("document.extracted", extractedEvent(case, UUID.randomUUID()))
        intake.handle("document.extracted", extractedEvent(case, UUID.randomUUID()))
        mine(owner).filter { it.template == "document_ready" } shouldHaveSize 1
    }

    @Test
    fun `an open return gets a reminder after 3 days and another after 10, each once`() {
        val owner = user()
        val case = withEmail(owner)
        idleSince(case, start.minus(Duration.ofDays(2)))
        service.sweepUnfinished() shouldBe 0

        clock.advance(Duration.ofDays(1).plusHours(1))
        service.sweepUnfinished() shouldBe 1
        service.sweepUnfinished() shouldBe 0
        clock.advance(Duration.ofDays(5))
        service.sweepUnfinished() shouldBe 0

        clock.advance(Duration.ofDays(3))
        service.sweepUnfinished() shouldBe 1
        service.sweepUnfinished() shouldBe 0
        val sent = mine(owner)
        sent.map { it.reason } shouldBe listOf("return.unfinished_3d", "return.unfinished_10d")
        sent.forEach {
            it.template shouldBe "return_unfinished"
            it.params.keys shouldBe setOf("link")
        }
    }

    @Test
    fun `new activity on the case allows the reminders again, a long idle case or a filed one gets none`() {
        val owner = user()
        val case = withEmail(owner)
        idleSince(case, start.minus(Duration.ofDays(4)))
        service.sweepUnfinished() shouldBe 1
        service.sweepUnfinished() shouldBe 0
        idleSince(case, start)
        clock.advance(Duration.ofDays(3).plusHours(1))
        service.sweepUnfinished() shouldBe 1

        val old = withEmail(user())
        idleSince(old, start.minus(Duration.ofDays(45)))
        val filed = withEmail(user())
        idleSince(filed, start.minus(Duration.ofDays(5)))
        jdbc.sql("update tax_case set status = 'filed' where id = ?").param(filed.id).update()
        service.sweepUnfinished() shouldBe 0
        emails.sent.none { it.recipient.userId == old.taxpayerId || it.recipient.userId == filed.taxpayerId } shouldBe true
    }

    @Test
    fun `switched off, nothing is asked`() {
        val owner = user()
        val case = withEmail(owner)
        idleSince(case, start.minus(Duration.ofDays(4)))
        val off = ReminderService(repository, details, emails, props.copy(enabled = false), clock)
        off.sweepUnfinished() shouldBe 0
        off.documentWaiting(case.id, UUID.fromString(owner), UUID.randomUUID()) shouldBe false
        emails.sent shouldHaveSize 0
    }
}
