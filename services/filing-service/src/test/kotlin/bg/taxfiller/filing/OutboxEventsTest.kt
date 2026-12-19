package bg.taxfiller.filing

import bg.taxfiller.filing.event.OutboxRelay
import bg.taxfiller.filing.event.OutboxSettings
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.security.Scopes
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** A clock the test moves by hand. */
private class MovableClock(
    @Volatile var now: Instant = Instant.now(), // test-quality: allow-clock outbox rows carry database timestamps from the real time
) : Clock() {
    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId?) = this

    override fun instant(): Instant = now
}

private class RecordingPublisher : CommandPublisher {
    val sent = CopyOnWriteArrayList<Triple<String, String, String>>()

    @Volatile var failing = false

    override fun publish(
        subject: String,
        messageId: String,
        data: ByteArray,
    ) {
        if (failing) error("broker away " + String(data))
        sent += Triple(subject, messageId, String(data))
    }
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class OutboxEventsTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var outboxRepository: OutboxRepository

    @Autowired lateinit var transactions: PlatformTransactionManager

    private fun relay(
        publisher: CommandPublisher,
        clock: Clock = Clock.systemUTC(), // test-quality: allow-clock due times are compared with database timestamps
    ) = OutboxRelay(outboxRepository, publisher, TransactionTemplate(transactions), clock, OutboxSettings())

    /** Rows of other tests must not take part: everything pending so far counts as delivered. */
    @BeforeEach
    fun clearPending() {
        jdbc.sql("update outbox_event set published_at = now() where published_at is null").update()
    }

    private fun outboxCount(): Int = jdbc.sql("select count(*) from outbox_event").query(Int::class.java).single()

    private fun row(caseId: UUID): Map<String, Any?> =
        jdbc
            .sql("select published_at, attempts, next_attempt_at from outbox_event where payload->>'caseId' = ?")
            .param(caseId.toString())
            .query { rs, _ ->
                mapOf(
                    "published" to rs.getTimestamp("published_at"),
                    "attempts" to rs.getInt("attempts"),
                    "next" to rs.getTimestamp("next_attempt_at"),
                )
            }.single()

    @Test
    fun `creating a case writes case created once, asking again does not`() {
        val owner = user()
        repeat(2) {
            mvc
                .post("/v1/cases") {
                    header("Authorization", bearer(owner))
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"taxYear":2026}"""
                }.andExpect { status { isOk() } }
        }
        val id = cases.listFor(UUID.fromString(owner)).single().id
        val created = outbox("case.created", id).single()
        created.fieldNames().asSequence().toSet() shouldBe setOf("eventId", "occurredAt", "caseId", "taxYear")
        created["taxYear"].asInt() shouldBe 2026
    }

    @Test
    fun `a rolled back change leaves no outbox row`() {
        val before = outboxCount()
        val owner = UUID.randomUUID()
        runCatching {
            TransactionTemplate(transactions).execute {
                cases.findOrCreate(owner, BG_2026)
                error("fail after the insert")
            }
        }
        outboxCount() shouldBe before
        cases.listFor(owner) shouldHaveSize 0
    }

    @Test
    fun `a status change row carries ids, statuses and the version only`() {
        val owner = user()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        val changed = outbox("case.status_changed", case.id).single()
        changed.fieldNames().asSequence().toSet() shouldBe
            setOf("eventId", "occurredAt", "caseId", "taxYear", "from", "to", "version", "actorId")
        changed["from"].asText() shouldBe "in_progress"
        changed["to"].asText() shouldBe "ready_for_review"
        changed["version"].asInt() shouldBe case.version
        changed["actorId"].asText() shouldBe owner
    }

    @Test
    fun `a delegate reading details, computation, documents and answers writes one data accessed row each`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val scopes = setOf(Scopes.CASE_READ, Scopes.DOCUMENTS_READ)
        val auth = "Bearer ${tokens.delegated(owner, accountant, scopes, setOf(2026))}"
        listOf("details", "computation", "documents", "interview").forEach { path ->
            mvc.get("/v1/cases/${case.id}/$path") { header("Authorization", auth) }.andExpect { status { isOk() } }
        }
        val rows = outbox("case.data_accessed", case.id)
        rows.map { it["category"].asText() } shouldBe listOf("details", "computation", "documents", "answers")
        rows.forEach {
            it.fieldNames().asSequence().toSet() shouldBe
                setOf("eventId", "occurredAt", "caseId", "taxYear", "taxpayerId", "actorId", "category")
            it["taxpayerId"].asText() shouldBe owner
            it["actorId"].asText() shouldBe accountant
        }
    }

    @Test
    fun `the owner reading and a delegate writing record no data accessed row`() {
        val owner = user()
        val case = newCase(owner)
        listOf("details", "computation", "documents", "interview").forEach { path ->
            mvc.get("/v1/cases/${case.id}/$path") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
        }
        val writer = "Bearer ${tokens.delegated(owner, accountant(), setOf(Scopes.CASE_WRITE), setOf(2026))}"
        putAnswer(case.id, writer).andExpect { status { isOk() } }
        outbox("case.data_accessed", case.id) shouldHaveSize 0
    }

    private fun decisions(
        resourceId: String,
        permission: String = "case.read",
    ): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'audit.decision.v1' and payload->>'resourceId' = ? and payload->>'permission' = ? order by created_at",
            ).params(resourceId, permission)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `a delegate's reads and refusals become decision records in the outbox, the owner's own reads do not`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        mvc.get("/v1/cases/${case.id}/details") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
        val reader = "Bearer ${tokens.delegated(owner, accountant, setOf(Scopes.CASE_READ), setOf(2026))}"
        mvc.get("/v1/cases/${case.id}/details") { header("Authorization", reader) }.andExpect { status { isOk() } }
        val otherYear = "Bearer ${tokens.delegated(owner, accountant, setOf(Scopes.CASE_READ), setOf(2025))}"
        mvc.get("/v1/cases/${case.id}/details") { header("Authorization", otherYear) }.andExpect { status { isForbidden() } }
        val rows = decisions(case.id.toString())
        // the endpoint's @Requires and the service's own check decide alike: one access, one record (O02)
        rows.map { "${it["result"].asText()} ${it["relationship"].asText()} ${it["reason"].asText()}" } shouldBe
            listOf("allow delegate null", "deny null grant_year_mismatch")
        rows.first()["owner"].asText() shouldBe owner
        rows.forEach {
            it["service"].asText() shouldBe "filing-service"
            it["subject"].asText() shouldBe owner
            it["actor"].asText() shouldBe accountant
            it["permission"].asText() shouldBe "case.read"
            it["schemaVersion"].asInt() shouldBe 1
        }
    }

    @Test
    fun `a refusal is recorded even though the request rolls back`() {
        val missing = UUID.randomUUID()
        val auth = "Bearer ${tokens.delegated(user(), accountant(), setOf(Scopes.CASE_READ), setOf(2026))}"
        mvc.get("/v1/cases/$missing/computation") { header("Authorization", auth) }.andExpect { status { isNotFound() } }
        decisions(missing.toString()).map { it["reason"].asText() } shouldBe listOf("not_found")
    }

    @Test
    fun `the relay publishes with the event id as message id and marks the row`() {
        val case = newCase(user())
        val publisher = RecordingPublisher()
        val relay = relay(publisher)

        relay.runOnce() shouldBe 1
        val (subject, messageId, payload) = publisher.sent.single()
        subject shouldBe "case.created"
        messageId shouldBe json.readTree(payload)["eventId"].asText()
        json.readTree(payload)["caseId"].asText() shouldBe case.id.toString()
        (row(case.id)["published"] != null) shouldBe true
        relay.runOnce() shouldBe 0
        publisher.sent shouldHaveSize 1
    }

    @Test
    fun `a failed publish is retried after a growing backoff`() {
        val case = newCase(user())
        val clock = MovableClock()
        val publisher = RecordingPublisher().also { it.failing = true }
        val relay = relay(publisher, clock)

        relay.runOnce() shouldBe 0
        row(case.id)["attempts"] shouldBe 1
        (row(case.id)["published"] == null) shouldBe true

        // inside the backoff nothing is tried
        publisher.failing = false
        relay.runOnce() shouldBe 0
        clock.now = clock.now.plus(relay.backoff(0)).plusSeconds(1)
        relay.runOnce() shouldBe 1
        (row(case.id)["published"] != null) shouldBe true
    }

    @Test
    fun `the backoff doubles from the base and stops at the cap`() {
        val relay = relay(RecordingPublisher())
        relay.backoff(0) shouldBe Duration.ofSeconds(5)
        relay.backoff(1) shouldBe Duration.ofSeconds(10)
        relay.backoff(3) shouldBe Duration.ofSeconds(40)
        relay.backoff(30) shouldBe Duration.ofMinutes(15)
    }

    @Test
    fun `a failed publish logs the subject and never the payload`() {
        val owner = user()
        val case = newCase(owner)
        val logger = LoggerFactory.getLogger(OutboxRelay::class.java) as Logger
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        logger.addAppender(appender)
        try {
            relay(RecordingPublisher().also { it.failing = true }).runOnce()
        } finally {
            logger.detachAppender(appender)
        }
        val text = appender.list.joinToString("\n") { it.formattedMessage + (it.throwableProxy?.message ?: "") }
        text shouldBe "outbox event not published subject=case.created attempts=1 error=IllegalStateException"
        text shouldNotContain case.id.toString()
        text shouldNotContain owner
    }
}
