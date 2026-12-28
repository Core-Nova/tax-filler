package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.event.PortalAccessChangedListener
import bg.taxfiller.filing.model.FirmGrantSource
import bg.taxfiller.filing.model.GrantsUnavailableException
import bg.taxfiller.filing.model.RulesTokenSource
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.PortalContactRepository
import bg.taxfiller.filing.service.FiledNoticeService
import bg.taxfiller.filing.service.JobStatusChange
import bg.taxfiller.filing.service.UserErasureService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Stands in for identity-service's grants (AF57): the firms each taxpayer token has a live grant for, or down. */
class FakeFirmGrants : FirmGrantSource {
    val granted: MutableSet<Pair<String, UUID>> = ConcurrentHashMap.newKeySet()

    @Volatile var down = false

    override fun hasLiveFirmGrant(
        firmId: UUID,
        taxYear: Int,
        country: String,
        bearerToken: String,
    ): Boolean {
        if (down) throw GrantsUnavailableException()
        return (bearerToken to firmId) in granted && taxYear == 2026 && country == "BG"
    }
}

@TestConfiguration
class FirmClientTestBeans {
    @Bean
    @Primary
    fun fakeFirmGrants(): FakeFirmGrants = FakeFirmGrants()

    /** filing-service's own token for tax-engine's document rules (AF57), as a test value. */
    @Bean
    @Primary
    fun testRulesToken(): RulesTokenSource = RulesTokenSource { RULES_TOKEN }

    companion object {
        const val RULES_TOKEN = "filing-rules-test-token"
    }
}

/** What every AF57/AF60 test needs: a firm, a granted owner and the new routes. */
abstract class FirmClientTestBase : CaseApiTestBase() {
    protected companion object {
        /** A fixed delivery time for the portal events: only their order matters. */
        val EVENT_TIME: Instant = Instant.parse("2026-12-01T10:00:00Z")
    }

    @Autowired lateinit var grants: FakeFirmGrants

    protected val firm: UUID = UUID.randomUUID()
    protected val client: UUID = UUID.randomUUID()

    protected fun openFirmCase(
        owner: String,
        firmId: UUID = firm,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/firm-client") {
            header("Authorization", bearer(owner))
            contentType = MediaType.APPLICATION_JSON
            content = """{"taxYear":2026,"country":"BG","firmId":"$firmId","clientId":"$client"}"""
        }

    @Autowired lateinit var portalAccess: PortalAccessChangedListener

    /** A token whose grant check passes: the fake matches the exact bearer, so the test keeps one token per owner. */
    protected fun grantedOwner(): Pair<String, String> {
        val owner = user()
        val token = tokens.user(owner)
        grants.granted += token to firm
        contactOf(owner)
        return owner to "Bearer $token"
    }

    /** practice-service's `practice.portal.access_changed.v1` for [owner] as a contact of [clientId] at [firmId], as delivered. */
    protected fun contactOf(
        owner: String,
        firmId: UUID = firm,
        clientId: UUID = client,
        active: Boolean = true,
        at: Instant = EVENT_TIME,
    ) {
        val accessId = UUID.nameUUIDFromBytes("$owner|$firmId|$clientId".toByteArray())
        val payload =
            """{"schemaVersion":1,"eventId":"${UUID.randomUUID()}","occurredAt":"$at","firmId":"$firmId","actorId":null,
            |"portalAccessId":"$accessId","clientId":"$clientId","contactId":"${UUID.randomUUID()}","accountId":"$owner",
            |"active":$active,"rights":["sign","pay","upload","approve"],"entityIds":[]}
            """.trimMargin().replace("\n", "")
        portalAccess.onEvent(Event(PracticeEvents.PORTAL_ACCESS_CHANGED, payload.toByteArray(), null, 1))
    }

    protected fun firmClientBody(
        firmId: UUID,
        clientId: UUID,
    ) = """{"taxYear":2026,"country":"BG","firmId":"$firmId","clientId":"$clientId"}"""

    protected fun post(
        path: String,
        auth: String?,
        body: String = "{}",
    ): ResultActionsDsl =
        mvc.post(path) {
            auth?.let { header("Authorization", it) }
            contentType = MediaType.APPLICATION_JSON
            content = body
        }
}

/** AF57 and AF60 with their flags on (and `privacy.taxpayer_keys`, which the questionnaire needs). */
@SpringBootTest(
    properties = [
        "taxfiller.filing.consumer-enabled=false",
        "taxfiller.filing.flags.enabled=privacy.taxpayer_keys,portal.questionnaire,portal.return_summary",
    ],
)
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, FirmClientTestBeans::class)
class FirmClientQuestionnaireTest : FirmClientTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var notices: FiledNoticeService

    @Autowired lateinit var contacts: PortalContactRepository

    @Autowired lateinit var erasure: UserErasureService

    @BeforeEach
    fun reset() {
        grants.down = false
    }

    /** Opens a firm case for a granted owner with her own token (the fake grant matches that token). */
    private fun firmCase(): Triple<String, String, TaxCase> {
        val (owner, auth) = grantedOwner()
        val opened =
            mvc.post("/v1/cases/firm-client") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"taxYear":2026,"country":"BG","firmId":"$firm","clientId":"$client"}"""
            }
        val id = UUID.fromString(body(opened.andExpect { status { isCreated() } })["id"].asText())
        return Triple(owner, auth, cases.find(id)!!)
    }

    private fun outbox(subject: String): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ?")
            .param(subject)
            .query(String::class.java)
            .list()

    private fun setStatus(
        caseId: UUID,
        status: String,
    ) {
        jdbc.sql("update tax_case set status = ? where id = ?").params(status, caseId).update()
    }

    @Test
    fun `she opens her case for the firm once, case created carries the firm and a second open is case_exists`() {
        val (_, auth, case) = firmCase()
        case.firmId shouldBe firm
        case.firmClientId shouldBe client
        val created = outbox("case.created").map { json.readTree(it) }.single { it["caseId"].asText() == case.id.toString() }
        created["firmId"].asText() shouldBe firm.toString()
        created["firmClientId"].asText() shouldBe client.toString()

        post("/v1/cases/firm-client", auth, """{"taxYear":2026,"country":"BG","firmId":"$firm","clientId":"$client"}""").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_exists") }
            jsonPath("$.caseId") { value(case.id.toString()) }
        }
    }

    @Test
    fun `without a live firm grant the case is refused with grant_required, and 503 when identity cannot say`() {
        val owner = user()
        contactOf(owner)
        openFirmCase(owner).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("grant_required") }
        }
        grants.down = true
        openFirmCase(owner).andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("grants_unavailable") }
        }
    }

    @Test
    fun `she opens a case only for her own client group - another client of the firm or of another firm is refused`() {
        val (_, auth) = grantedOwner()
        val otherFirm = UUID.randomUUID()
        grants.granted += auth.removePrefix("Bearer ") to otherFirm
        post("/v1/cases/firm-client", auth, firmClientBody(firm, UUID.randomUUID())).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("not_client_contact") }
        }
        post("/v1/cases/firm-client", auth, firmClientBody(otherFirm, client)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("not_client_contact") }
        }
        post("/v1/cases/firm-client", auth, firmClientBody(firm, client)).andExpect { status { isCreated() } }
    }

    @Test
    fun `an ended portal access refuses, an older event does not bring it back, and erasure forgets it`() {
        val (owner, auth) = grantedOwner()
        val now = EVENT_TIME
        contactOf(owner, active = false, at = now.plusSeconds(60))
        contactOf(owner, active = true, at = now.minusSeconds(60))
        post("/v1/cases/firm-client", auth, firmClientBody(firm, client)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("not_client_contact") }
        }

        val other = user()
        contactOf(other)
        contacts.isActiveContact(UUID.fromString(other), firm, client) shouldBe true
        erasure.erase(UUID.fromString(other))
        contacts.isActiveContact(UUID.fromString(other), firm, client) shouldBe false
        // an access event read after the erasure must not bring the erased person's id back
        contactOf(other, at = EVENT_TIME.plusSeconds(60))
        contacts.isActiveContact(UUID.fromString(other), firm, client) shouldBe false
    }

    @Test
    fun `only she in person opens it - a delegate is refused, no token is 401, a bad body is 400`() {
        post(
            "/v1/cases/firm-client",
            delegated(user(), "case:read", "case:write"),
            """{"taxYear":2026,"country":"BG","firmId":"$firm","clientId":"$client"}""",
        ).andExpect { status { isForbidden() } }
        post("/v1/cases/firm-client", null).andExpect { status { isUnauthorized() } }
        post("/v1/cases/firm-client", bearer(user()), """{"taxYear":2026,"country":"BG"}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
    }

    @Test
    fun `her answers are sealed with her data key and read back the same by her and by the firm's delegate`() {
        val (owner, auth, case) = firmCase()
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
        val row =
            jdbc
                .sql("select value::text as value, value_enc, value_kid from answer where case_id = ? and question_key = 'Q1'")
                .param(case.id)
                .query { rs, _ -> Triple(rs.getString(1), rs.getString(2), rs.getString(3)) }
                .single()
        row.first shouldBe null
        row.third shouldBe TaxpayerKeys.DEK_KEY_ID
        row.second shouldNotContain "\"a\""

        getJson("/v1/cases/${case.id}/answers", auth).andExpect { jsonPath("$.answers.Q1") { value("a") } }
        getJson("/v1/cases/${case.id}/answers", delegated(owner, "case:read")).andExpect {
            status { isOk() }
            jsonPath("$.answers.Q1") { value("a") }
        }
        getJson("/v1/cases/${case.id}/interview", auth).andExpect { jsonPath("$.step.question.key") { value("Q2") } }
    }

    @Test
    fun `a personal case keeps plain answers`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        jdbc
            .sql("select value_enc is null and value is not null from answer where case_id = ?")
            .param(case.id)
            .query(Boolean::class.java)
            .single() shouldBe true
    }

    @Test
    fun `her answers lock once the return went to her and the firm's send-back reopens them`() {
        val (owner, auth, case) = firmCase()
        mapOf("awaiting_client_approval" to "sent_for_approval", "approved" to "approved").forEach { (status, reason) ->
            setStatus(case.id, status)
            putAnswer(case.id, auth, "Q1", "b").andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("answers_locked") }
                jsonPath("$.reason") { value(reason) }
            }
        }
        // a filed return is frozen for everyone (403 case_locked, PV20); the progress names the reason
        mapOf("awaiting_client_approval" to "sent_for_approval", "approved" to "approved", "filed" to "filed").forEach { (status, reason) ->
            setStatus(case.id, status)
            getJson("/v1/cases/${case.id}/progress", auth).andExpect {
                jsonPath("$.locked") { value(true) }
                jsonPath("$.lockReason") { value(reason) }
            }
        }
        // the firm (a delegate) may still change it while she is asked to approve: the case drops back, as journey 13
        setStatus(case.id, "awaiting_client_approval")
        putAnswer(case.id, delegated(owner, "case:read", "case:write"), "Q1", "b").andExpect { status { isOk() } }
        cases.find(case.id)!!.status shouldBe "in_progress"
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
    }

    @Test
    fun `progress shows blocks and counts to her and the firm's delegate and nobody else`() {
        val (owner, auth, case) = firmCase()
        putAnswer(case.id, auth, "Q1", "b").andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/progress", auth).andExpect {
            status { isOk() }
            jsonPath("$.answered") { value(1) }
            jsonPath("$.total") { value(2) }
            jsonPath("$.complete") { value(false) }
            jsonPath("$.locked") { value(false) }
            jsonPath("$.submittedAt") { value(null) }
        }
        getJson("/v1/cases/${case.id}/progress", delegated(owner, "case:read")).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/progress", bearer(user())).andExpect { status { isNotFound() } }
        val personal = newCase(user())
        getJson("/v1/cases/${personal.id}/progress", bearer(personal.taxpayerId.toString())).andExpect { status { isNotFound() } }
    }

    @Test
    fun `she submits only a complete questionnaire, in person, and may still change answers after`() {
        val (owner, auth, case) = firmCase()
        post("/v1/cases/${case.id}/submit", auth).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_not_complete") }
        }
        putAnswer(case.id, auth, "Q1", "b").andExpect { status { isOk() } }
        putAnswer(case.id, auth, "Q3", "x").andExpect { status { isOk() } }
        post("/v1/cases/${case.id}/submit", delegated(owner, "case:read", "case:write")).andExpect { status { isForbidden() } }
        post("/v1/cases/${case.id}/submit", auth).andExpect { status { isNoContent() } }
        val submitted = body(getJson("/v1/cases/${case.id}/progress", auth))["submittedAt"]
        submitted.isNull shouldBe false
        putAnswer(case.id, auth, "Q3", "y").andExpect { status { isOk() } }
        setStatus(case.id, "awaiting_client_approval")
        post("/v1/cases/${case.id}/submit", auth).andExpect { jsonPath("$.code") { value("answers_locked") } }
    }

    @Test
    fun `the summary reads the latest computation, and her paid note shows in it`() {
        val (owner, auth, case) = firmCase()
        getJson("/v1/cases/${case.id}/summary", auth).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("computation_not_found") }
        }
        getJson("/v1/cases/${case.id}/computation", auth).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/summary", auth).andExpect {
            status { isOk() }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.result.kind") { value("refund") }
            jsonPath("$.result.amount") { value("100.00") }
            jsonPath("$.withheld") { value("0.00") }
            jsonPath("$.current") { value(true) }
        }
        getJson("/v1/cases/${case.id}/summary", delegated(owner, "case:read")).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/summary", bearer(user())).andExpect { status { isNotFound() } }

        post("/v1/cases/${case.id}/paid-note", auth, """{"paidOn":"2099-01-01"}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("paid_on_invalid") }
        }
        post("/v1/cases/${case.id}/paid-note", delegated(owner, "case:read", "case:write"), """{"paidOn":"2026-12-01"}""")
            .andExpect { status { isForbidden() } }
        post("/v1/cases/${case.id}/paid-note", auth, """{"paidOn":"2026-12-01"}""").andExpect { status { isNoContent() } }
        getJson("/v1/cases/${case.id}/summary", auth).andExpect { jsonPath("$.paidOn") { value("2026-12-01") } }
    }

    @Test
    fun `work-service reads a firm case's required documents with its own token, and only a firm case`() {
        val (_, auth, case) = firmCase()
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
        val service = "Bearer ${tokens.service("taxfiller-work-service", setOf("documents:required"), "filing-service")}"
        engine.tokensSeen.clear()
        getJson("/v1/cases/${case.id}/documents/required", service).andExpect {
            status { isOk() }
            jsonPath("$.documents[0].docType") { value("sb_45_1") }
        }
        engine.tokensSeen shouldContain FirmClientTestBeans.RULES_TOKEN

        val personal = newCase(user())
        getJson("/v1/cases/${personal.id}/documents/required", service).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("firm_case_required") }
        }
        val noScope = "Bearer ${tokens.service("taxfiller-work-service", setOf("flags:read"), "filing-service")}"
        getJson("/v1/cases/${case.id}/documents/required", noScope).andExpect { status { isForbidden() } }
        // a person still reads it with their own token, as before
        getJson("/v1/cases/${case.id}/documents/required", auth).andExpect { status { isOk() } }
    }

    @Test
    fun `a filed job tells her by the sign of the result, once per job event, and nothing without a case id`() {
        val (_, auth, case) = firmCase()
        getJson("/v1/cases/${case.id}/computation", auth).andExpect { status { isOk() } }
        val event = UUID.randomUUID()
        notices.onJobStatusChanged(JobStatusChange(event, firm, "filed", case.id)) shouldBe "case.refund_due"
        notices.onJobStatusChanged(JobStatusChange(event, firm, "filed", case.id))
        val sent = outbox("notify.requested").map { json.readTree(it) }.filter { it["refs"]["caseId"].asText() == case.id.toString() }
        sent.size shouldBe 1
        sent.single()["eventKey"].asText() shouldBe "case.refund_due"
        sent.single()["recipientIds"][0].asText() shouldBe case.taxpayerId.toString()
        sent.single()["recipientAudience"].asText() shouldBe "account"

        notices.onJobStatusChanged(JobStatusChange(UUID.randomUUID(), firm, "filed", null)) shouldBe null
        notices.onJobStatusChanged(JobStatusChange(UUID.randomUUID(), firm, "in_progress", case.id)) shouldBe null
        notices.onJobStatusChanged(JobStatusChange(UUID.randomUUID(), UUID.randomUUID(), "filed", case.id)) shouldBe null
    }

    @Test
    fun `every saved answer of her firm case tells work-service by id only, a personal case's do not`() {
        val (owner, auth, case) = firmCase()
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
        putAnswer(case.id, delegated(owner, "case:read", "case:write"), "Q1", "b").andExpect { status { isOk() } }
        val changed = outbox("case.answers_changed").map { json.readTree(it) }.filter { it["caseId"].asText() == case.id.toString() }
        changed.size shouldBe 2
        changed.forEach {
            it["firmId"].asText() shouldBe firm.toString()
            it["firmClientId"].asText() shouldBe client.toString()
            it.fieldNames().asSequence().toSet() - "schemaVersion" shouldBe
                setOf("eventId", "occurredAt", "caseId", "taxYear", "firmId", "firmClientId")
        }

        val personalOwner = user()
        val personal = newCase(personalOwner)
        putAnswer(personal.id, bearer(personalOwner), "Q1", "a").andExpect { status { isOk() } }
        outbox("case.answers_changed").none { it.contains(personal.id.toString()) } shouldBe true
    }

    @Test
    fun `no answer reaches a log line or an event`() {
        val logger = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
        val appender = ListAppender<ILoggingEvent>().also { it.start() }
        logger.addAppender(appender)
        val marker = "answer-marker-${UUID.randomUUID()}"
        val (_, auth, case) = firmCase()
        try {
            putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
            putAnswer(case.id, auth, "Q3", marker).andExpect { status { isOk() } }
            getJson("/v1/cases/${case.id}/progress", auth).andExpect { status { isOk() } }
        } finally {
            logger.detachAppender(appender)
        }
        appender.list.filter { it.formattedMessage.contains(marker) }.shouldBeEmpty()
        jdbc
            .sql("select payload::text from outbox_event where payload::text like ?")
            .param("%$marker%")
            .query(String::class.java)
            .list()
            .shouldBeEmpty()
    }
}

/** AF57 and AF60 off (the default), with the data keys on: the new routes are 404 and answers stay plain. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=privacy.taxpayer_keys"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, FirmClientTestBeans::class)
class FirmClientQuestionnaireOffTest : FirmClientTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var notices: FiledNoticeService

    @Test
    fun `with the flags off the new routes answer 404 and a filed job sends nothing`() {
        val (owner, auth) = grantedOwner()
        post("/v1/cases/firm-client", auth, """{"taxYear":2026,"country":"BG","firmId":"$firm","clientId":"$client"}""")
            .andExpect { status { isNotFound() } }
        val case = newCase(owner)
        getJson("/v1/cases/${case.id}/progress", auth).andExpect { status { isNotFound() } }
        post("/v1/cases/${case.id}/submit", auth).andExpect { status { isNotFound() } }
        getJson("/v1/cases/${case.id}/summary", auth).andExpect { status { isNotFound() } }
        post("/v1/cases/${case.id}/paid-note", auth, """{"paidOn":"2026-12-01"}""").andExpect { status { isNotFound() } }
        putAnswer(case.id, auth, "Q1", "a").andExpect { status { isOk() } }
        notices.onJobStatusChanged(JobStatusChange(UUID.randomUUID(), firm, "filed", case.id)) shouldBe null
    }
}

/** The questionnaire on but the taxpayer data keys off: a firm case cannot be protected, so it is not opened. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=portal.questionnaire"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class, FirmClientTestBeans::class)
class FirmClientKeysOffTest : FirmClientTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Test
    fun `without privacy taxpayer_keys a firm case is refused with keys_unavailable`() {
        val (_, auth) = grantedOwner()
        post("/v1/cases/firm-client", auth, """{"taxYear":2026,"country":"BG","firmId":"$firm","clientId":"$client"}""").andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("keys_unavailable") }
        }
    }
}
