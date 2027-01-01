package bg.taxfiller.filing

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.FieldCounts
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.RegisteredJurisdiction
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.sql.DriverManager
import java.util.UUID

/** Throwaway schema in the PostgreSQL started by `pnpm infra:up` (no Docker on the Windows side). */
object FilingTestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/filing"
    private const val USER = "filing_svc"
    private const val PASSWORD = "dev-service"
    val schema: String = "test_" + System.nanoTime().toString(36)
    val url: String by lazy {
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c -> c.createStatement().use { it.execute("create schema \"$schema\"") } }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$BASE?currentSchema=$schema"
    }
}

/**
 * Stands in for tax-engine with three questions: Q1 (a or b), Q2 only when Q1 is a, Q3 always.
 * Same response shape as the real service, which has its own tests.
 */
class FakeEngine : EngineClient {
    private val json = ObjectMapper()
    val tokensSeen = mutableListOf<String>()
    val atSeen = mutableListOf<String?>()
    val viewSeen = mutableListOf<String?>()

    /** The pack version this stand-in reports; a test moves it to simulate a new pack going live. */
    @Volatile var packVersion = "test"

    /** The pack checksum this stand-in reports in a computation (null: an engine that sends none). */
    @Volatile var packChecksum: String? = "ab".repeat(32)

    /** The reason of the stand-in's outcome. */
    @Volatile var outcomeReason = "handoff"

    override fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String?,
        view: String?,
    ): JsonNode {
        tokensSeen += bearerToken
        atSeen += at
        viewSeen += view
        val applicable = listOfNotNull("Q1", "Q2".takeIf { answers["Q1"] == "a" }, "Q3")
        val obsolete = answers.keys.filter { it !in applicable }
        val first = applicable.firstOrNull { answers[it] == null }
        val next = at?.takeIf { it in applicable } ?: first
        val previous = applicable.takeWhile { it != next }.lastOrNull { answers[it] != null }
        val blockOf = { k: String -> if (k == "Q3") "two" else "one" }
        val page =
            if (view == "block" && next != null) {
                mapOf(
                    "block" to blockOf(next),
                    "questions" to applicable.filter { blockOf(it) == blockOf(next) }.map { mapOf("key" to it, "type" to "SINGLE") },
                )
            } else {
                null
            }
        return json.valueToTree(
            mapOf(
                "question" to next?.let { mapOf("key" to it, "type" to "SINGLE") },
                "page" to page,
                "done" to (first == null),
                "previous" to previous,
                "progress" to mapOf("answered" to applicable.count { answers[it] != null }, "total" to applicable.size),
                "obsolete" to obsolete,
                "packVersion" to packVersion,
                "outcomeQuestion" to if (first == null) "Q3" else null,
                "outcome" to
                    if (first == null) {
                        mapOf(
                            "key" to "o1",
                            "needsReturn" to false,
                            "reason" to outcomeReason,
                            "title" to mapOf("bg" to "т", "en" to "t"),
                            "text" to mapOf("bg" to "т", "en" to "t"),
                            "verify" to true,
                        )
                    } else {
                        null
                    },
            ),
        )
    }

    override fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String? =
        when {
            key !in setOf("Q1", "Q2", "Q3") -> "unknown_question"
            key == "Q1" && value !in setOf("a", "b") -> "not_an_option"
            value == null -> "required"
            else -> null
        }

    override fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode {
        tokensSeen += bearerToken
        val docs =
            listOfNotNull(
                mapOf(
                    "docType" to "sb_45_1",
                    "required" to true,
                    "count" to 2,
                    "because" to listOf("Q1"),
                    "repeatable" to true,
                    "labelField" to "employer_name",
                ).takeIf { answers["Q1"] == "a" },
                mapOf("docType" to "other", "required" to false),
            )
        return json.valueToTree(mapOf("documents" to docs))
    }

    /** Set to true to make compute and missing fail as if tax-engine were down. */
    @Volatile var down = false

    /** The `tax.result` the stand-in computes: below zero is a refund. */
    @Volatile var taxResult = "-100.00"

    /** What the stand-in lists as missing, as the engine would. */
    @Volatile var missingFromEngine: List<Map<String, Any>> =
        listOf(
            mapOf(
                "kind" to "QUESTION",
                "key" to "Q3",
                "reason" to mapOf("bg" to "липсва", "en" to "missing"),
                "refs" to emptyList<String>(),
            ),
        )
    val computeCalls =
        java.util.concurrent.atomic
            .AtomicInteger()
    val missingCalls =
        java.util.concurrent.atomic
            .AtomicInteger()

    @Volatile var lastInput: EngineCaseInput? = null

    fun reset() {
        down = false
        taxResult = "-100.00"
        packVersion = "test"
        packChecksum = "ab".repeat(32)
        outcomeReason = "handoff"
        computeCalls.set(0)
        missingCalls.set(0)
        lastInput = null
    }

    override fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode {
        computeCalls.incrementAndGet()
        if (down) throw EngineUnavailableException()
        lastInput = input
        return json.valueToTree(
            mapOf(
                "taxYear" to jurisdiction.taxYear,
                "currency" to "EUR",
                "packVersion" to packVersion,
                "packChecksum" to packChecksum,
                "answerCount" to input.answers.size,
                "tax" to mapOf("result" to taxResult),
                "formRows" to
                    listOf(
                        mapOf("code" to "main.IV.result", "label" to mapOf("bg" to "Резултат", "en" to "Result"), "value" to taxResult),
                        mapOf(
                            "code" to "main.answers",
                            "label" to mapOf("bg" to "Отговори", "en" to "Answers"),
                            "value" to "${input.answers.size}",
                        ),
                    ),
            ),
        )
    }

    override fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode {
        missingCalls.incrementAndGet()
        if (down) throw EngineUnavailableException()
        lastInput = input
        return json.valueToTree(mapOf("currency" to "EUR", "missing" to missingFromEngine))
    }

    private fun field(
        key: String,
        type: String,
        required: Boolean = false,
    ) = mapOf("key" to key, "type" to type, "required" to required, "label" to mapOf("bg" to "bg $key", "en" to "en $key"))

    override fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode? {
        val fields =
            when (docType) {
                "sb_45_1" ->
                    listOf(
                        field("employer_eik", "eik", true),
                        field("taxable_income", "money", true),
                        field("employee_egn", "egn"),
                        field("tax_year", "year"),
                        field("employer_name", "text"),
                    )
                "other" ->
                    listOf(
                        field("description", "text", true),
                        field("amount", "money"),
                        field("paid_on", "date"),
                        field("iban", "iban"),
                        field("flag", "checkbox"),
                    )
                "donation" ->
                    listOf(
                        field("recipient_name", "text"),
                        field("recipient_class", "choice", true) +
                            (
                                "options" to
                                    listOf("low", "mid", "high").map { mapOf("value" to it, "label" to mapOf("bg" to it, "en" to it)) }
                            ),
                        field("amount", "money", true),
                    )
                else -> return null
            }
        return json.valueToTree(mapOf("docType" to docType, "scanned" to (docType == "sb_45_1"), "fields" to fields))
    }
}

/** A new BG 2026 case as the test registry opens it (pack "test", EUR). */
val BG_2026 = NewCase("BG", 2026, "test", "EUR")

/**
 * Stands in for tax-engine's pack registry (CY09): BG 2026 open (pack "test", EUR), BG 2025 closed (BGN), default BG 2026.
 * A test may replace [list] or set [down]; [reset] puts both back.
 */
class FakeJurisdictions : JurisdictionSource {
    @Volatile var list: JurisdictionList = STANDARD

    @Volatile var down = false

    val calls =
        java.util.concurrent.atomic
            .AtomicInteger()

    fun reset() {
        list = STANDARD
        down = false
    }

    override fun list(
        subject: String,
        bearerToken: String,
    ): JurisdictionList {
        calls.incrementAndGet()
        if (down) throw EngineUnavailableException()
        return list
    }

    companion object {
        val STANDARD =
            JurisdictionList(
                listOf(
                    RegisteredJurisdiction("BG", 2025, "2025.1.0", "closed", "BGN"),
                    RegisteredJurisdiction("BG", 2026, "test", "open", "EUR"),
                ),
                EngineJurisdiction("BG", 2026),
            )
    }
}

/** Captures the usage events instead of publishing them. */
class CapturingCaseUsage : CaseUsageEvents {
    data class Seen(
        val subject: String,
        val caseId: UUID,
        val taxYear: Int,
        val docType: String? = null,
        val counts: FieldCounts? = null,
    )

    val seen = java.util.concurrent.CopyOnWriteArrayList<Seen>()

    fun of(
        subject: String,
        caseId: UUID,
    ) = seen.filter { it.subject == subject && it.caseId == caseId }

    override fun answered(case: TaxCase) {
        seen += Seen("case.answered", case.id, case.taxYear)
    }

    override fun documentsStarted(case: TaxCase) {
        seen += Seen("case.documents_started", case.id, case.taxYear)
    }

    override fun proposalConfirmed(
        case: TaxCase,
        docType: String,
        counts: FieldCounts,
    ) {
        seen += Seen("case.proposal_confirmed", case.id, case.taxYear, docType, counts)
    }
}

@TestConfiguration
class FilingTestBeans {
    @Bean
    @Primary
    fun capturingUsage(): CapturingCaseUsage = CapturingCaseUsage()

    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier("filing-service")

    /** AC07: identity's approval tokens, signed in tests with the same throwaway key and their own audience. */
    @Bean
    @Primary
    fun testApprovalLinkTokens(tokens: TestTokens): bg.taxfiller.filing.model.ApprovalLinkTokens =
        bg.taxfiller.filing.config.NimbusApprovalLinkTokens(
            com.nimbusds.jose.jwk.source
                .ImmutableJWKSet(tokens.jwkSet),
            tokens.issuer,
            "taxfiller-approval-link",
        )

    @Bean
    @Primary
    fun fakeEngine(): FakeEngine = FakeEngine()

    @Bean
    @Primary
    fun fakeCorrectionWindows(): FakeCorrectionWindows = FakeCorrectionWindows()

    @Bean
    @Primary
    fun fakeJurisdictions(): FakeJurisdictions = FakeJurisdictions()
}

/** Stands in for tax-engine's correction window (PV20); null = the pack could not be read. */
class FakeCorrectionWindows : bg.taxfiller.filing.model.CorrectionWindowSource {
    @Volatile var window: bg.taxfiller.filing.model.CorrectionWindow? = null

    override fun windowOf(
        jurisdiction: EngineJurisdiction,
        bearerToken: String,
    ): bg.taxfiller.filing.model.CorrectionWindow? = window
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class FilingServiceTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var engine: FakeEngine

    private fun user() = UUID.randomUUID().toString()

    private fun bearer(userId: String) = "Bearer ${tokens.user(userId)}"

    private fun createCase(
        auth: String,
        year: Int = 2026,
    ): JsonNode =
        json.readTree(
            mvc
                .post("/v1/cases") {
                    header("Authorization", auth)
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"taxYear":$year}"""
                }.andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )

    private fun answer(
        auth: String,
        caseId: String,
        key: String,
        value: String,
        ifMatch: Int? = null,
    ): ResultActionsDsl =
        mvc.put("/v1/cases/$caseId/answers/$key") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", "\"$it\"") }
            contentType = MediaType.APPLICATION_JSON
            content = """{"value":$value}"""
        }

    @Test
    fun `every endpoint needs a token`() {
        mvc.get("/v1/cases").andExpect { status { isUnauthorized() } }
        mvc
            .post("/v1/cases") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"taxYear":2026}"""
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `creating a case is idempotent and the currency is the pack's`() {
        val auth = bearer(user())
        val first = createCase(auth)
        val second = createCase(auth)
        second["id"].asText() shouldBe first["id"].asText()
        // currency and pack version come from the registry entry (CY06, CY09)
        first["currency"].asText() shouldBe "EUR"
        first["country"].asText() shouldBe "BG"
        first["jurisdiction"]["packVersion"].asText() shouldBe "test"
        first["taxYear"].asInt() shouldBe 2026
        mvc.get("/v1/cases") { header("Authorization", auth) }.andExpect {
            jsonPath("$.length()") { value(1) }
        }
    }

    private fun storedVersion(id: String) =
        jdbc
            .sql("select rule_pack_version from tax_case where id = ?::uuid")
            .param(id)
            .query(String::class.java)
            .single()

    @Test
    fun `a case keeps its answers when the engine reports a newer pack version and stores the new version`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()

        jdbc
            .sql("select rule_pack_version from tax_case where id = ?::uuid")
            .param(id)
            .query(String::class.java)
            .list()
            .single()
        try {
            engine.packVersion = "2031.0.1"
            mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
                jsonPath("$.step.packVersion") { value("2031.0.1") }
            }
            storedVersion(id) shouldBe "2031.0.1"
            answer(auth, id, "Q1", "\"a\"").andExpect { status { isOk() } }
            answer(auth, id, "Q2", "\"x\"").andExpect { status { isOk() } }

            // a new pack goes live mid-season: the case moves to it without losing anything
            engine.packVersion = "2031.0.2"
            mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
                jsonPath("$.step.packVersion") { value("2031.0.2") }
                jsonPath("$.answers.Q1") { value("a") }
                jsonPath("$.answers.Q2") { value("x") }
                jsonPath("$.step.question.key") { value("Q3") }
            }
            storedVersion(id) shouldBe "2031.0.2"
            jdbc
                .sql("select count(*) from answer where case_id = ?::uuid")
                .param(id)
                .query(Int::class.java)
                .single() shouldBe 2
        } finally {
            engine.packVersion = "test"
        }
    }

    @Test
    fun `an unsupported tax year is refused`() {
        mvc
            .post("/v1/cases") {
                header("Authorization", bearer(user()))
                contentType = MediaType.APPLICATION_JSON
                content = """{"taxYear":2019}"""
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("tax_year_not_supported") }
            }
    }

    @Test
    fun `the database keeps only the shape of the currency, the pack decides which one (CY09)`() {
        val insert = { currency: String ->
            runCatching {
                jdbc
                    .sql("insert into tax_case (id, taxpayer_id, tax_year, currency) values (?, ?, 2026, ?)")
                    .params(UUID.randomUUID(), UUID.randomUUID(), currency)
                    .update()
            }
        }
        insert("euro").isFailure shouldBe true
        insert("BGN").isSuccess shouldBe true
    }

    @Test
    fun `answering walks the interview and stores the answers`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.question.key") { value("Q1") }
            jsonPath("$.step.progress.answered") { value(0) }
        }
        answer(auth, id, "Q1", "\"a\"").andExpect {
            status { isOk() }
            jsonPath("$.step.question.key") { value("Q2") }
            jsonPath("$.case.version") { value(1) }
        }
        answer(auth, id, "Q2", "\"x\"").andExpect { jsonPath("$.step.question.key") { value("Q3") } }
        answer(auth, id, "Q3", "\"y\"").andExpect {
            jsonPath("$.step.done") { value(true) }
            // the engine's outcome reaches the client unchanged
            jsonPath("$.step.outcome.key") { value("o1") }
            jsonPath("$.step.outcome.needsReturn") { value(false) }
            jsonPath("$.step.outcome.verify") { value(true) }
            jsonPath("$.answers.Q1") { value("a") }
            jsonPath("$.answers.Q3") { value("y") }
        }
    }

    @Test
    fun `an interview that ends in an outcome saves it on the case and returns it`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        engine.outcomeReason = "notCovered"
        answer(auth, id, "Q1", "\"b\"")
        mvc.get("/v1/cases/$id") { header("Authorization", auth) }.andExpect { jsonPath("$.outcome") { value(null) } }
        answer(auth, id, "Q3", "\"y\"").andExpect {
            jsonPath("$.case.outcome.key") { value("o1") }
            jsonPath("$.case.outcome.reason") { value("notCovered") }
            jsonPath("$.case.outcome.questionKey") { value("Q3") }
            jsonPath("$.case.outcome.packVersion") { value("test") }
            jsonPath("$.step.outcome.reason") { value("notCovered") }
            jsonPath("$.step.outcomeQuestion") { value("Q3") }
        }
        mvc.get("/v1/cases/$id") { header("Authorization", auth) }.andExpect {
            jsonPath("$.outcome.key") { value("o1") }
            jsonPath("$.outcome.reason") { value("notCovered") }
        }
        jdbc
            .sql("select outcome_reason from tax_case where id = ?")
            .param(UUID.fromString(id))
            .query(String::class.java)
            .single() shouldBe "notCovered"
        // revisiting an earlier question keeps the saved outcome: the answers did not change
        mvc.get("/v1/cases/$id/interview?at=Q1") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.question.key") { value("Q1") }
            jsonPath("$.case.outcome.key") { value("o1") }
        }
        engine.outcomeReason = "handoff"
    }

    @Test
    fun `an answer change that removes the outcome clears it`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"b\"")
        answer(auth, id, "Q3", "\"y\"").andExpect { jsonPath("$.case.outcome.reason") { value("handoff") } }
        // Q1 = a brings Q2 back, unanswered: the interview is open again
        answer(auth, id, "Q1", "\"a\"").andExpect {
            jsonPath("$.step.question.key") { value("Q2") }
            jsonPath("$.case.outcome") { value(null) }
        }
        mvc.get("/v1/cases/$id") { header("Authorization", auth) }.andExpect { jsonPath("$.outcome") { value(null) } }
        jdbc
            .sql(
                "select outcome_key is null and outcome_reason is null and outcome_question is null and outcome_pack_version is null from tax_case where id = ?",
            ).param(UUID.fromString(id))
            .query(Boolean::class.java)
            .single() shouldBe true
    }

    @Test
    fun `the database refuses an outcome with an unknown reason`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        runCatching {
            jdbc
                .sql("update tax_case set outcome_key = 'x', outcome_reason = 'bogus' where id = ?")
                .param(UUID.fromString(id))
                .update()
        }.isFailure shouldBe true
    }

    @Test
    fun `changing an earlier answer keeps the answers that no longer apply, marked obsolete and not served`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"a\"")
        answer(auth, id, "Q2", "\"x\"")
        answer(auth, id, "Q1", "\"b\"").andExpect {
            jsonPath("$.step.question.key") { value("Q3") }
            jsonPath("$.answers.Q2") { doesNotExist() }
        }
        rows(id, "true") shouldBe 2
        rows(id, "obsolete_at is not null") shouldBe 1
        rows(id, "question_key = 'Q2' and obsolete_at is not null") shouldBe 1

        // the question applies again: the kept answer is not revived, it is asked afresh and the new answer clears the mark
        answer(auth, id, "Q1", "\"a\"").andExpect {
            jsonPath("$.step.question.key") { value("Q2") }
            jsonPath("$.answers.Q2") { doesNotExist() }
        }
        answer(auth, id, "Q2", "\"y\"").andExpect { jsonPath("$.answers.Q2") { value("y") } }
        rows(id, "obsolete_at is not null") shouldBe 0
        rows(id, "true") shouldBe 2
    }

    private fun rows(
        caseId: String,
        filter: String,
    ) = jdbc
        .sql("select count(*) from answer where case_id = ? and $filter")
        .param(UUID.fromString(caseId))
        .query(Int::class.java)
        .single()

    @Test
    fun `invalid answers are refused with the engine's code and nothing is stored`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"zzz\"").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("not_an_option") }
        }
        answer(auth, id, "NOPE", "\"a\"").andExpect { jsonPath("$.code") { value("unknown_question") } }
        answer(auth, id, "bad key!", "\"a\"").andExpect { status { isBadRequest() } }
        jdbc
            .sql("select count(*) from answer where case_id = ?")
            .param(UUID.fromString(id))
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `another user cannot see, read or answer the case, and learns nothing about it`() {
        val owner = bearer(user())
        val stranger = bearer(user())
        val id = createCase(owner)["id"].asText()
        mvc.get("/v1/cases/$id") { header("Authorization", stranger) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        mvc.get("/v1/cases/$id/interview") { header("Authorization", stranger) }.andExpect { status { isNotFound() } }
        answer(stranger, id, "Q1", "\"a\"").andExpect { status { isNotFound() } }
        // same answer as for a case that does not exist at all
        mvc.get("/v1/cases/${UUID.randomUUID()}") { header("Authorization", stranger) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        mvc.get("/v1/cases") { header("Authorization", stranger) }.andExpect { jsonPath("$.length()") { value(0) } }
    }

    private fun delegatedAuth(
        client: String,
        accountant: String,
        scopes: Set<String>,
        years: Set<Int> = setOf(2026),
    ) = "Bearer ${tokens.delegated(client, accountant, scopes, years)}"

    @Test
    fun `an accountant acts only inside the granted scopes and years, and is recorded as the actor`() {
        val client = user()
        val accountant = user()
        val id = createCase(bearer(client))["id"].asText()

        // read-only grant: may read, may not write
        val readOnly = delegatedAuth(client, accountant, setOf(Scopes.CASE_READ))
        mvc.get("/v1/cases/$id") { header("Authorization", readOnly) }.andExpect { status { isOk() } }
        answer(readOnly, id, "Q1", "\"a\"").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }

        // grant for another year: nothing
        val wrongYear = delegatedAuth(client, accountant, setOf(Scopes.CASE_READ, Scopes.CASE_WRITE), setOf(2025))
        mvc.get("/v1/cases/$id") { header("Authorization", wrongYear) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("grant_year_mismatch") }
        }
        mvc.get("/v1/cases") { header("Authorization", wrongYear) }.andExpect { jsonPath("$.length()") { value(0) } }

        // no scopes at all: nothing
        mvc
            .get(
                "/v1/cases/$id",
            ) { header("Authorization", delegatedAuth(client, accountant, emptySet())) }
            .andExpect { status { isForbidden() } }

        // read and write: works, and the answer records the accountant, not the client
        val full = delegatedAuth(client, accountant, setOf(Scopes.CASE_READ, Scopes.CASE_WRITE))
        answer(full, id, "Q1", "\"b\"").andExpect { status { isOk() } }
        jdbc
            .sql("select answered_by from answer where case_id = ? and question_key = 'Q1'")
            .param(UUID.fromString(id))
            .query(UUID::class.java)
            .single()
            .toString() shouldBe accountant

        // a delegate cannot create cases for the client
        mvc
            .post("/v1/cases") {
                header("Authorization", full)
                contentType = MediaType.APPLICATION_JSON
                content = """{"taxYear":2026}"""
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("owner_in_person_required") }
            }
    }

    @Test
    fun `a write based on a stale version is refused and nothing changes`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"a\"", ifMatch = 0).andExpect { status { isOk() } }
        // a second editor still thinks the version is 0
        answer(auth, id, "Q1", "\"b\"", ifMatch = 0).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_changed") }
        }
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
            jsonPath("$.answers.Q1") { value("a") }
            jsonPath("$.case.version") { value(1) }
        }
        // with the current version it goes through
        answer(auth, id, "Q1", "\"b\"", ifMatch = 1).andExpect { status { isOk() } }
    }

    @Test
    fun `the caller's token is passed on to the engine`() {
        val userId = user()
        val auth = bearer(userId)
        val id = createCase(auth)["id"].asText()
        engine.tokensSeen.clear()
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect { status { isOk() } }
        engine.tokensSeen.size shouldNotBe 0
        engine.tokensSeen.all { "Bearer $it" == auth } shouldBe true
    }

    @Test
    fun `revisiting a question returns its stored value`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"b\"")
        // Q3 is next and has no stored value yet
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.question.key") { value("Q3") }
            jsonPath("$.currentValue") { value(null) }
            jsonPath("$.answers.Q1") { value("b") }
        }
    }

    @Test
    fun `at shows an earlier answered question with its stored value and previous`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        answer(auth, id, "Q1", "\"b\"")
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.question.key") { value("Q3") }
            jsonPath("$.step.previous") { value("Q1") }
        }
        mvc.get("/v1/cases/$id/interview?at=Q1") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.question.key") { value("Q1") }
            jsonPath("$.step.previous") { value(null) }
            jsonPath("$.currentValue") { value("b") }
        }
    }

    @Test
    fun `an invalid at is ignored and never reaches the engine`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        engine.atSeen.clear()
        mvc
            .get("/v1/cases/$id/interview?at=${java.net.URLEncoder.encode("../x y", "UTF-8")}") { header("Authorization", auth) }
            .andExpect { jsonPath("$.step.question.key") { value("Q1") } }
        engine.atSeen.all { it == null } shouldBe true
    }

    @Test
    fun `view=block passes to the engine and the page carries the stored values of its questions`() {
        val auth = bearer(user())
        val id = createCase(auth)["id"].asText()
        engine.viewSeen.clear()
        mvc.get("/v1/cases/$id/interview") { header("Authorization", auth) }.andExpect { jsonPath("$.step.page") { doesNotExist() } }
        engine.viewSeen.all { it == null } shouldBe true
        mvc.get("/v1/cases/$id/interview?view=block") { header("Authorization", auth) }.andExpect {
            jsonPath("$.step.page.block") { value("one") }
            jsonPath("$.step.page.questions.length()") { value(1) }
            jsonPath("$.step.page.values") { isEmpty() }
        }
        // answering with view=block returns the page with the follow-up and the stored value
        mvc
            .put("/v1/cases/$id/answers/Q1?view=block") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = "{\"value\":\"a\"}"
            }.andExpect {
                jsonPath("$.step.page.questions.length()") { value(2) }
                jsonPath("$.step.page.values.Q1") { value("a") }
                jsonPath("$.step.page.values.Q2") { doesNotExist() }
            }
        // an unknown view is not passed on
        engine.viewSeen.clear()
        mvc
            .get(
                "/v1/cases/$id/interview?view=evil",
            ) { header("Authorization", auth) }
            .andExpect { jsonPath("$.step.page") { doesNotExist() } }
        engine.viewSeen.all { it == null } shouldBe true
    }
}
