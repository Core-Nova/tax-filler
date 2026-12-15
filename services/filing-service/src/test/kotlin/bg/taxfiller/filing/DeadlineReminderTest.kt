package bg.taxfiller.filing

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.config.ReminderProperties
import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.repository.ReminderRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.service.DeadlineReminderService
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
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/** Counts every request, duplicates included (the real stream drops a repeated message id; these tests must not rely on that). */
class CountingRequester : EmailRequester {
    val requests = CopyOnWriteArrayList<EmailRequested>()
    var failing = false

    override fun request(command: EmailRequested): Boolean {
        if (failing) return false
        requests.add(command)
        return true
    }
}

class FakeDeadlines : DeadlineSource {
    val dates = mutableMapOf<Int, LocalDate>()
    var unavailable = false

    override fun filingDeadline(taxYear: Int): LocalDate? {
        if (unavailable) throw DeadlineUnavailableException("engine_down")
        return dates[taxYear]
    }
}

/** O07: reminders at 30, 7 and 1 days before the filing deadline, with a fake clock, a restart and two replicas. */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.reminders.enabled=true",
        "taxfiller.filing.reminders.scheduler-enabled=false",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, ReminderTestBeans::class)
class DeadlineReminderTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var repository: ReminderRepository

    @Autowired lateinit var details: TaxpayerDetailsRepository

    private val props =
        ReminderProperties(enabled = true, deadlineEnabled = true, publicBaseUrl = "https://app.taxfiller.localhost")
    private val due = LocalDate.parse("2027-04-30")
    private val deadlines = FakeDeadlines()
    private val requester = CountingRequester()
    private lateinit var clock: FakeClock

    /** 12:00 in Sofia (summer time, UTC+3) on [day]. */
    private fun at(day: String): Instant = Instant.parse("${day}T09:00:00Z")

    @BeforeEach
    fun fresh() {
        requester.requests.clear()
        requester.failing = false
        deadlines.dates.clear()
        deadlines.dates[2026] = due
        deadlines.unavailable = false
        clock = FakeClock(at("2027-03-20"))
    }

    private fun service(
        requesterToUse: EmailRequester = requester,
        properties: ReminderProperties = props,
    ) = DeadlineReminderService(repository, details, requesterToUse, deadlines, properties, clock)

    private fun withEmail(owner: String) =
        newCase(owner).also {
            jdbc
                .sql("insert into taxpayer_details (case_id, email, updated_by) values (?, ?, ?)")
                .params(it.id, "${UUID.randomUUID()}@example.com", UUID.fromString(owner))
                .update()
        }

    private fun goTo(day: String) = clock.advance(Duration.between(clock.instant(), at(day)))

    private fun mine(owner: String) = requester.requests.filter { it.recipient.userId.toString() == owner }

    @Test
    fun `reminders go out at 30, 7 and 1 days before the deadline, once each, none after it`() {
        val owner = user()
        withEmail(owner)
        val sweeper = service()
        sweeper.sweepDeadlines()
        mine(owner) shouldHaveSize 0

        goTo("2027-03-31")
        sweeper.sweepDeadlines()
        sweeper.sweepDeadlines()
        goTo("2027-04-15")
        sweeper.sweepDeadlines()
        mine(owner).map { it.reason } shouldBe listOf("return.deadline_30d")

        goTo("2027-04-23")
        sweeper.sweepDeadlines()
        goTo("2027-04-29")
        sweeper.sweepDeadlines()
        goTo("2027-04-30")
        sweeper.sweepDeadlines()
        goTo("2027-05-02")
        sweeper.sweepDeadlines()
        val sent = mine(owner)
        sent.map { it.reason } shouldBe listOf("return.deadline_30d", "return.deadline_7d", "return.deadline_1d")
        sent.map { it.params.getValue("date") }.distinct() shouldBe listOf("2027-04-30")
        sent.map { it.messageId }.distinct() shouldHaveSize 3
        sent.forEach {
            it.template shouldBe "deadline_reminder"
            it.params.keys shouldBe setOf("date", "link")
            it.params.getValue("link") shouldStartWith "https://app.taxfiller.localhost/"
            (it.messageId.length < 100) shouldBe true
            it.reason shouldNotContain "@"
        }
    }

    @Test
    fun `a service that was away sends only the nearest offset reached, not all missed ones`() {
        val owner = user()
        withEmail(owner)
        goTo("2027-04-25")
        service().sweepDeadlines()
        goTo("2027-04-26")
        service().sweepDeadlines()
        mine(owner).map { it.reason } shouldBe listOf("return.deadline_7d")
    }

    @Test
    fun `a restart in the middle sends nothing twice`() {
        val owner = user()
        withEmail(owner)
        goTo("2027-03-31")
        service().sweepDeadlines()
        goTo("2027-04-23")
        service().sweepDeadlines()
        // the process restarts: a new instance with no memory of what it did, the claims are in the database
        val restarted = service()
        restarted.sweepDeadlines()
        goTo("2027-04-29")
        restarted.sweepDeadlines()
        service().sweepDeadlines()
        mine(owner).map { it.reason } shouldBe listOf("return.deadline_30d", "return.deadline_7d", "return.deadline_1d")
    }

    @Test
    fun `two replicas sweeping at the same moment ask once per person`() {
        val owners = List(8) { user() }
        owners.forEach { withEmail(it) }
        goTo("2027-03-31")
        val replicas = List(3) { service() }
        val pool = Executors.newFixedThreadPool(replicas.size)
        val start = CountDownLatch(1)
        try {
            replicas
                .map { r ->
                    pool.submit {
                        start.await()
                        repeat(3) { r.sweepDeadlines() }
                    }
                }.also { start.countDown() }
                .forEach { it.get() }
        } finally {
            pool.shutdown()
        }
        owners.forEach { mine(it) shouldHaveSize 1 }
    }

    @Test
    fun `a failed request is released and the next sweep asks again`() {
        val owner = user()
        withEmail(owner)
        goTo("2027-03-31")
        requester.failing = true
        service().sweepDeadlines()
        mine(owner) shouldHaveSize 0
        requester.failing = false
        service().sweepDeadlines()
        mine(owner) shouldHaveSize 1
    }

    @Test
    fun `nothing at night, for a filed return, without an address, or while the deadline is unknown`() {
        val night = user()
        withEmail(night)
        val filed = user()
        withEmail(filed).also { jdbc.sql("update tax_case set status = 'filed' where id = ?").param(it.id).update() }
        val noAddress = user()
        newCase(noAddress)
        goTo("2027-03-31")
        clock.advance(Duration.ofHours(-6)) // 06:00 Sofia: outside the sending window
        service().sweepDeadlines()
        clock.advance(Duration.ofHours(6))

        deadlines.unavailable = true
        service().sweepDeadlines()
        deadlines.unavailable = false
        deadlines.dates.clear() // the engine has no deadline for the year
        service().sweepDeadlines()
        requester.requests.none { it.recipient.userId.toString() in listOf(night, filed, noAddress) } shouldBe true

        deadlines.dates[2026] = due
        service().sweepDeadlines()
        mine(night) shouldHaveSize 1
        mine(filed) shouldHaveSize 0
        mine(noAddress) shouldHaveSize 0
    }

    @Test
    fun `switched off, and the offsets come from configuration`() {
        val owner = user()
        withEmail(owner)
        goTo("2027-03-31")
        service(properties = props.copy(deadlineEnabled = false)).sweepDeadlines() shouldBe 0
        service(properties = props.copy(enabled = false)).sweepDeadlines() shouldBe 0
        mine(owner) shouldHaveSize 0
        service(properties = props.copy(deadlineOffsetsDays = listOf(45, 3))).sweepDeadlines()
        mine(owner).map { it.reason } shouldBe listOf("return.deadline_45d")
    }

    @Test
    fun `a deadline moved later asks again for the new date`() {
        val owner = user()
        withEmail(owner)
        goTo("2027-03-31")
        service().sweepDeadlines()
        deadlines.dates[2026] = LocalDate.parse("2027-05-10")
        goTo("2027-04-12")
        service().sweepDeadlines()
        mine(owner).map { it.params.getValue("date") } shouldBe listOf("2027-04-30", "2027-05-10")
    }
}
