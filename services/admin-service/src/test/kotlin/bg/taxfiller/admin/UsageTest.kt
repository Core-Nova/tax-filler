package bg.taxfiller.admin

import bg.taxfiller.admin.mapper.UsageEventMapper
import bg.taxfiller.admin.model.UsageMetric
import bg.taxfiller.admin.service.UsageEventHandler
import bg.taxfiller.admin.service.UsageRecorder
import bg.taxfiller.admin.service.UsageRequestGate
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.hasSize
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

private val USER_ID = UUID.fromString("11111111-2222-3333-4444-555555555555")
private val CASE_ID = UUID.fromString("66666666-7777-8888-9999-000000000000")

private fun userJson(
    id: UUID,
    at: String,
) = """{"eventId":"$id","occurredAt":"$at","userId":"$USER_ID"}"""

private fun caseJson(
    id: UUID,
    at: String,
    year: Int = 2026,
) = """{"eventId":"$id","occurredAt":"$at","caseId":"$CASE_ID","taxYear":$year}"""

private fun proposalJson(
    id: UUID,
    at: String,
    total: Int,
    corrected: Int,
) =
    """{"eventId":"$id","occurredAt":"$at","caseId":"$CASE_ID","taxYear":2026,"docType":"sb_45_1","fieldsTotal":$total,"fieldsCorrected":$corrected}"""

private fun emailJson(
    id: UUID,
    at: String,
) = """{"eventId":"$id","occurredAt":"$at","template":"verify-email"}"""

private fun extractedJson(vararg confidences: Double): String {
    val fields = confidences.joinToString(",") { """{"key":"k","value":"v","confidence":$it,"page":0,"bbox":null}""" }
    val head = """"documentId":"$CASE_ID","ownerId":"$USER_ID","caseId":"$CASE_ID","taxYear":2026"""
    return """{$head,"status":"done","docType":"sb_45_1","fields":[$fields]}"""
}

private const val FAILED_JSON =
    """{"documentId":"66666666-7777-8888-9999-000000000000","ownerId":"u","status":"failed","reason":"unreadable"}"""

class UsageEventMapperTest {
    private val json = jacksonObjectMapper().findAndRegisterModules().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
    private val clock = Clock.fixed(Instant.parse("2026-11-16T10:00:00Z"), ZoneOffset.UTC)
    private val mapper = UsageEventMapper(json, clock)
    private val at = "2026-11-16T09:00:00Z"

    private fun counts(
        subject: String,
        body: String,
        messageId: String? = null,
    ) = mapper.map(subject, messageId, body.toByteArray())!!.counts.map { Triple(it.metric, it.taxYear, it.amount) }

    @Test
    fun `each account, case and email subject counts its metric, with the tax year where it has one`() {
        val id = UUID.randomUUID()
        counts("user.registered", userJson(id, at)) shouldBe listOf(Triple(UsageMetric.SIGNUPS, null, 1L))
        counts("user.verified", userJson(id, at)) shouldBe listOf(Triple(UsageMetric.VERIFIED, null, 1L))
        counts("case.created", caseJson(id, at, 2025)) shouldBe listOf(Triple(UsageMetric.CASES_STARTED, 2025, 1L))
        counts("case.answered", caseJson(id, at)) shouldBe listOf(Triple(UsageMetric.FIRST_ANSWERS, 2026, 1L))
        counts("case.documents_started", caseJson(id, at)) shouldBe listOf(Triple(UsageMetric.DOCUMENTS_STARTED, 2026, 1L))
        counts("case.review_opened", caseJson(id, at)) shouldBe listOf(Triple(UsageMetric.REVIEW_OPENED, 2026, 1L))
        counts("case.prepared", caseJson(id, at)) shouldBe listOf(Triple(UsageMetric.PREPARED, 2026, 1L))
        counts("notify.email.sent", emailJson(id, at)) shouldBe listOf(Triple(UsageMetric.EMAILS_SENT, null, 1L))
        counts("notify.email.failed", emailJson(id, at)) shouldBe listOf(Triple(UsageMetric.EMAILS_FAILED, null, 1L))
    }

    @Test
    fun `a confirmed proposal adds one proposal and the field sums, and nothing for zero corrections`() {
        counts("case.proposal_confirmed", proposalJson(UUID.randomUUID(), at, 12, 3)) shouldContainExactlyInAnyOrder
            listOf(
                Triple(UsageMetric.PROPOSALS_CONFIRMED, 2026, 1L),
                Triple(UsageMetric.FIELDS_CONFIRMED, 2026, 12L),
                Triple(UsageMetric.FIELDS_CORRECTED, 2026, 3L),
            )
        counts("case.proposal_confirmed", proposalJson(UUID.randomUUID(), at, 5, 0)) shouldContainExactlyInAnyOrder
            listOf(Triple(UsageMetric.PROPOSALS_CONFIRMED, 2026, 1L), Triple(UsageMetric.FIELDS_CONFIRMED, 2026, 5L))
    }

    @Test
    fun `a scan is read when every confidence is at least 0_90, needs review when one is below`() {
        counts("document.extracted", extractedJson(0.99, 0.90, 1.0), "extracted:a:1") shouldBe
            listOf(Triple(UsageMetric.SCANS_READ, null, 1L))
        counts("document.extracted", extractedJson(0.99, 0.89), "extracted:a:1") shouldBe
            listOf(Triple(UsageMetric.SCANS_NEEDS_REVIEW, null, 1L))
        counts("document.failed", FAILED_JSON, "failed:a:1") shouldBe listOf(Triple(UsageMetric.SCANS_FAILED, null, 1L))
    }

    @Test
    fun `a document event gets its id from the message id and the time of receipt, and keeps no document or user id`() {
        val first = mapper.map("document.extracted", "extracted:a:1", extractedJson(0.95).toByteArray())!!
        val again = mapper.map("document.extracted", "extracted:a:1", extractedJson(0.95).toByteArray())!!
        val other = mapper.map("document.extracted", "extracted:b:1", extractedJson(0.95).toByteArray())!!
        first.eventId shouldBe again.eventId
        (first.eventId == other.eventId) shouldBe false
        first.occurredAt shouldBe clock.instant()
        first.toString().contains(USER_ID.toString()) shouldBe false
        first.toString().contains(CASE_ID.toString()) shouldBe false
    }

    @Test
    fun `the mapped event keeps no user, case or document id`() {
        val event = mapper.map("case.created", null, caseJson(UUID.randomUUID(), at).toByteArray())!!
        event.toString().contains(CASE_ID.toString()) shouldBe false
        val user = mapper.map("user.registered", null, userJson(UUID.randomUUID(), at).toByteArray())!!
        user.toString().contains(USER_ID.toString()) shouldBe false
    }

    @Test
    fun `only the subjects that are counted are read, the other events of the streams are not a fault`() {
        listOf("user.registered", "case.created", "document.extracted").all(mapper::counts) shouldBe true
        mapper.counts("case.answers_changed") shouldBe false
    }

    @Test
    fun `unknown subjects and malformed payloads give nothing`() {
        mapper.map("case.something_else", null, caseJson(UUID.randomUUID(), at).toByteArray()) shouldBe null
        mapper.map("user.deleted", null, userJson(UUID.randomUUID(), at).toByteArray()) shouldBe null
        mapper.map("user.registered", null, "not json".toByteArray()) shouldBe null
        mapper.map("case.created", null, """{"eventId":"x"}""".toByteArray()) shouldBe null
    }
}

class UsageRequestGateTest {
    private val gate = UsageRequestGate()

    private fun code(
        from: String?,
        to: String?,
        year: String?,
    ) = shouldThrow<ProblemException> { gate.range(from, to, year) }.code

    @Test
    fun `a range is at most 366 days and in order`() {
        gate.range("2026-01-01", "2027-01-01", null).taxYear shouldBe null
        for ((from, to) in listOf("2026-01-01" to "2027-01-02", "2026-02-01" to "2026-01-01")) {
            shouldThrow<ProblemException> { gate.range(from, to, null) }.status.value() shouldBe 400
        }
    }

    @Test
    fun `dates and tax year are validated with a code each`() {
        code(null, "2026-01-01", null) shouldBe "missing_from"
        code("2026-01-01", "", null) shouldBe "missing_to"
        code("2026-02-30", "2026-03-01", null) shouldBe "invalid_date"
        code("01.02.2026", "2026-03-01", null) shouldBe "invalid_date"
        code("2026-01-01", "2026-01-02", "abc") shouldBe "invalid_tax_year"
        code("2026-01-01", "2026-01-02", "99999") shouldBe "invalid_tax_year"
    }
}

@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class UsageCountingTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var handler: UsageEventHandler

    @Autowired lateinit var recorder: UsageRecorder

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private val analyst get() = tokens.user("analyst-1", setOf(Role.TAX_USER, Role.ANALYST))

    @BeforeEach
    fun clean() {
        jdbc.update("delete from daily_counter")
        jdbc.update("delete from processed_event")
    }

    private fun send(
        subject: String,
        body: String,
        messageId: String? = null,
    ) = handler.handle(subject, messageId, body.toByteArray())

    private fun count(
        day: String,
        metric: UsageMetric,
        year: Int? = null,
    ): Long =
        jdbc
            .queryForList(
                "select coalesce(sum(count), 0) from daily_counter where day = ?::date and metric = ? and coalesce(tax_year, 0) = ?",
                Long::class.java,
                day,
                metric.key,
                year ?: 0,
            ).single()

    private fun columns(table: String) =
        jdbc.queryForList(
            "select column_name from information_schema.columns where table_schema = current_schema() and table_name = ?",
            String::class.java,
            table,
        )

    private fun get(
        path: String,
        token: String = analyst,
    ): ResultActionsDsl = mvc.get(path) { header("Authorization", "Bearer $token") }

    @Test
    fun `an event at 23_30 UTC on 31 March counts for 1 April in Sofia`() {
        send("user.registered", userJson(UUID.randomUUID(), "2026-03-31T23:30:00Z"))
        send("user.registered", userJson(UUID.randomUUID(), "2026-03-31T20:59:00Z"))
        count("2026-04-01", UsageMetric.SIGNUPS) shouldBe 1
        count("2026-03-31", UsageMetric.SIGNUPS) shouldBe 1
    }

    @Test
    fun `in winter the Sofia day starts at 22_00 UTC`() {
        send("user.verified", userJson(UUID.randomUUID(), "2026-12-31T22:30:00Z"))
        count("2027-01-01", UsageMetric.VERIFIED) shouldBe 1
    }

    @Test
    fun `case metrics are kept per tax year`() {
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z", 2025))
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:05:00Z", 2026))
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:10:00Z", 2026))
        send("case.answered", caseJson(UUID.randomUUID(), "2026-11-16T09:10:00Z", 2026))
        send("case.documents_started", caseJson(UUID.randomUUID(), "2026-11-16T09:10:00Z", 2026))
        send("case.review_opened", caseJson(UUID.randomUUID(), "2026-11-16T09:10:00Z", 2026))
        send("case.prepared", caseJson(UUID.randomUUID(), "2026-11-16T09:10:00Z", 2026))
        count("2026-11-16", UsageMetric.CASES_STARTED, 2025) shouldBe 1
        count("2026-11-16", UsageMetric.CASES_STARTED, 2026) shouldBe 2
        count("2026-11-16", UsageMetric.FIRST_ANSWERS, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.DOCUMENTS_STARTED, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.REVIEW_OPENED, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.PREPARED, 2026) shouldBe 1
    }

    @Test
    fun `fields confirmed and corrected are summed over proposals`() {
        send("case.proposal_confirmed", proposalJson(UUID.randomUUID(), "2026-11-16T09:00:00Z", 12, 3))
        send("case.proposal_confirmed", proposalJson(UUID.randomUUID(), "2026-11-16T10:00:00Z", 8, 1))
        count("2026-11-16", UsageMetric.PROPOSALS_CONFIRMED, 2026) shouldBe 2
        count("2026-11-16", UsageMetric.FIELDS_CONFIRMED, 2026) shouldBe 20
        count("2026-11-16", UsageMetric.FIELDS_CORRECTED, 2026) shouldBe 4
    }

    @Test
    fun `PV15b every usage subject counts a payload of a newer schema version with unknown fields like the known one`() {
        val at = "2026-11-16T09:00:00Z"
        val bodies =
            listOf(
                Triple("user.registered", userJson(UUID.randomUUID(), at), UsageMetric.SIGNUPS),
                Triple("user.verified", userJson(UUID.randomUUID(), at), UsageMetric.VERIFIED),
                Triple("case.created", caseJson(UUID.randomUUID(), at), UsageMetric.CASES_STARTED),
                Triple("case.proposal_confirmed", proposalJson(UUID.randomUUID(), at, 4, 1), UsageMetric.PROPOSALS_CONFIRMED),
                Triple("notify.email.sent", emailJson(UUID.randomUUID(), at), UsageMetric.EMAILS_SENT),
                Triple("notify.email.failed", emailJson(UUID.randomUUID(), at), UsageMetric.EMAILS_FAILED),
            )
        bodies.forEach { (subject, body, _) -> handler.handle(subject, UUID.randomUUID().toString(), FutureEvents.newer(subject, body)) }
        count("2026-11-16", UsageMetric.SIGNUPS) shouldBe 1
        count("2026-11-16", UsageMetric.VERIFIED) shouldBe 1
        count("2026-11-16", UsageMetric.CASES_STARTED, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.PROPOSALS_CONFIRMED, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.EMAILS_SENT) shouldBe 1
        count("2026-11-16", UsageMetric.EMAILS_FAILED) shouldBe 1
        handler.handle("document.extracted", "extracted:f:v1", FutureEvents.newer("document.extracted", extractedJson(0.95)))
        handler.handle("document.failed", "failed:f:v1", FutureEvents.newer("document.failed", FAILED_JSON))
        val today = LocalDate.now(UsageRecorder.SOFIA).toString()
        count(today, UsageMetric.SCANS_READ) shouldBe 1
        count(today, UsageMetric.SCANS_FAILED) shouldBe 1
    }

    @Test
    fun `scans split into read, needs review and failed, emails into sent and failed`() {
        send("document.extracted", extractedJson(0.95, 0.91), "extracted:1:v1")
        send("document.extracted", extractedJson(0.95, 0.5), "extracted:2:v1")
        send("document.failed", FAILED_JSON, "failed:3:v1")
        send("notify.email.sent", emailJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        send("notify.email.failed", emailJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        val today = LocalDate.now(UsageRecorder.SOFIA).toString()
        count(today, UsageMetric.SCANS_READ) shouldBe 1
        count(today, UsageMetric.SCANS_NEEDS_REVIEW) shouldBe 1
        count(today, UsageMetric.SCANS_FAILED) shouldBe 1
        count("2026-11-16", UsageMetric.EMAILS_SENT) shouldBe 1
        count("2026-11-16", UsageMetric.EMAILS_FAILED) shouldBe 1
    }

    @Test
    fun `the same event id twice counts once`() {
        val id = UUID.randomUUID()
        repeat(3) { send("case.proposal_confirmed", proposalJson(id, "2026-11-16T09:00:00Z", 10, 2)) }
        send("user.registered", userJson(id, "2026-11-16T09:00:00Z"))
        count("2026-11-16", UsageMetric.PROPOSALS_CONFIRMED, 2026) shouldBe 1
        count("2026-11-16", UsageMetric.FIELDS_CONFIRMED, 2026) shouldBe 10
        count("2026-11-16", UsageMetric.SIGNUPS) shouldBe 0
        jdbc.queryForObject("select count(*) from processed_event", Int::class.java) shouldBe 1
    }

    @Test
    fun `a redelivered document event counts once, a rescan with a new template set counts again`() {
        send("document.extracted", extractedJson(0.95), "extracted:doc:v1")
        send("document.extracted", extractedJson(0.95), "extracted:doc:v1")
        send("document.extracted", extractedJson(0.95), "extracted:doc:v2")
        count(LocalDate.now(UsageRecorder.SOFIA).toString(), UsageMetric.SCANS_READ) shouldBe 2
    }

    @Test
    fun `a malformed or unknown message changes nothing`() {
        send("user.registered", "garbage")
        send("case.unknown", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        jdbc.queryForObject("select count(*) from daily_counter", Int::class.java) shouldBe 0
        jdbc.queryForObject("select count(*) from processed_event", Int::class.java) shouldBe 0
    }

    @Test
    fun `no id is stored beside the counts, only the event id for de-duplication`() {
        send("user.registered", userJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        send("document.extracted", extractedJson(0.95), "extracted:$CASE_ID:v1")
        columns("daily_counter") shouldContainExactlyInAnyOrder listOf("day", "metric", "tax_year", "tax_year_key", "count")
        columns("processed_event") shouldContainExactlyInAnyOrder listOf("event_id", "seen_at")
        val stored = jdbc.queryForList("select d::text from daily_counter d", String::class.java).joinToString()
        stored.contains(USER_ID.toString()) shouldBe false
        stored.contains(CASE_ID.toString()) shouldBe false
        val ids = jdbc.queryForList("select event_id::text from processed_event", String::class.java)
        ids.contains(USER_ID.toString()) shouldBe false
        ids.contains(CASE_ID.toString()) shouldBe false
    }

    @Test
    fun `processed event ids older than 8 days are deleted`() {
        jdbc.update("insert into processed_event values (?, now() - interval '9 days')", UUID.randomUUID())
        jdbc.update("insert into processed_event values (?, now() - interval '7 days')", UUID.randomUUID())
        recorder.purge() shouldBe 1
        jdbc.queryForObject("select count(*) from processed_event", Int::class.java) shouldBe 1
    }

    @Test
    fun `the daily API lists every day of the range with every metric`() {
        send("user.registered", userJson(UUID.randomUUID(), "2026-11-14T09:00:00Z"))
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z", 2025))
        send("case.created", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z", 2026))
        get("/v1/usage/daily?from=2026-11-14&to=2026-11-16").andExpect {
            status { isOk() }
            jsonPath("$.days", hasSize<Any>(3))
            jsonPath("$.days[0].day") { value("2026-11-14") }
            jsonPath("$.days[0].metrics.signups") { value(1) }
            jsonPath("$.days[1].metrics.signups") { value(0) }
            jsonPath("$.days[1].metrics.cases_started") { value(0) }
            jsonPath("$.days[2].metrics.cases_started") { value(2) }
            jsonPath("$.days[2].metrics.scans_read") { value(0) }
        }
        get("/v1/usage/daily?from=2026-11-14&to=2026-11-16&taxYear=2026").andExpect {
            jsonPath("$.days[2].metrics.cases_started") { value(1) }
            jsonPath("$.days[0].metrics.signups") { value(1) }
        }
    }

    @Test
    fun `the funnel lists the six steps in order with totals`() {
        send("user.registered", userJson(UUID.randomUUID(), "2026-11-14T09:00:00Z"))
        send("user.registered", userJson(UUID.randomUUID(), "2026-11-15T09:00:00Z"))
        send("user.verified", userJson(UUID.randomUUID(), "2026-11-15T09:00:00Z"))
        send("case.answered", caseJson(UUID.randomUUID(), "2026-11-15T09:00:00Z"))
        send("case.prepared", caseJson(UUID.randomUUID(), "2026-11-16T09:00:00Z"))
        get("/v1/usage/funnel?from=2026-11-14&to=2026-11-16").andExpect {
            status { isOk() }
            jsonPath("$.steps", hasSize<Any>(6))
            jsonPath("$.steps[0].step") { value("signups") }
            jsonPath("$.steps[0].count") { value(2) }
            jsonPath("$.steps[1].step") { value("verified") }
            jsonPath("$.steps[1].count") { value(1) }
            jsonPath("$.steps[2].step") { value("first_answers") }
            jsonPath("$.steps[3].step") { value("documents_started") }
            jsonPath("$.steps[4].step") { value("review_opened") }
            jsonPath("$.steps[5].step") { value("prepared") }
            jsonPath("$.steps[5].count") { value(1) }
        }
    }

    @Test
    fun `the summary has today, 7d and 30d`() {
        // test-quality: allow-clock the usage summary windows are cut from the service clock, which is the real time
        val base = Instant.now()
        val now = base.toString()
        // Six whole days back: one hour more falls on the eighth day when the test runs in the first hour after midnight
        val weekAgo = base.minusSeconds(6L * 86_400).toString()
        val monthAgo = base.minusSeconds(20L * 86_400).toString()
        val ancient = base.minusSeconds(45L * 86_400).toString()
        send("user.registered", userJson(UUID.randomUUID(), now))
        send("user.registered", userJson(UUID.randomUUID(), weekAgo))
        send("user.registered", userJson(UUID.randomUUID(), monthAgo))
        send("user.registered", userJson(UUID.randomUUID(), ancient))
        get("/v1/usage/summary").andExpect {
            status { isOk() }
            jsonPath("$.periods.today.signups") { value(1) }
            jsonPath("$.periods.7d.signups") { value(2) }
            jsonPath("$.periods.30d.signups") { value(3) }
            jsonPath("$.periods.today.emails_failed") { value(0) }
        }
    }

    @Test
    fun `the staff roles holding usage read may read, others get 403, no token 401`() {
        val query = "?from=2026-11-14&to=2026-11-16"
        for (path in listOf("/v1/usage/summary", "/v1/usage/daily$query", "/v1/usage/funnel$query")) {
            get(path, tokens.user("a", setOf(Role.ANALYST))).andExpect { status { isOk() } }
            get(path, tokens.user("b", setOf(Role.ADMIN))).andExpect { status { isOk() } }
            // the permission catalogue gives SUPPORT `usage.read` (PV06 follows the catalogue; before, SUPPORT got 403)
            get(path, tokens.user("c", setOf(Role.SUPPORT))).andExpect { status { isOk() } }
            get(path, tokens.withAmr("e", setOf(Role.ANALYST), listOf("pwd"))).andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("second_factor_required") }
            }
            get(path, tokens.user("d", setOf(Role.TAX_USER))).andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("staff_role_required") }
            }
            get(path, tokens.service("svc", setOf("flags:read"), ADMIN_AUDIENCE)).andExpect { status { isForbidden() } }
            mvc.get(path).andExpect { status { isUnauthorized() } }
        }
    }

    @Test
    fun `bad ranges are 400 problem details with a code`() {
        val bad =
            mapOf(
                "" to "missing_from",
                "?from=2026-11-14" to "missing_to",
                "?from=2026-11-14&to=2026-11-10" to "invalid_range",
                "?from=2026-13-01&to=2026-11-10" to "invalid_date",
                "?from=2025-01-01&to=2026-01-02" to "range_too_long",
                "?from=2026-11-14&to=2026-11-16&taxYear=x" to "invalid_tax_year",
            )
        for ((query, code) in bad) {
            for (path in listOf("/v1/usage/daily", "/v1/usage/funnel")) {
                get(path + query).andExpect {
                    status { isBadRequest() }
                    content { string(containsString(code)) }
                }
            }
        }
        get("/v1/usage/daily?from=2026-01-01&to=2027-01-01").andExpect { status { isOk() } }
        get("/v1/usage/daily?from=2026-01-01&to=2027-01-02").andExpect { status { isBadRequest() } }
        get("/v1/usage/daily?from=2026-01-01&to=2026-01-02").andExpect { content { string(not(containsString("code\":\"invalid"))) } }
    }
}
