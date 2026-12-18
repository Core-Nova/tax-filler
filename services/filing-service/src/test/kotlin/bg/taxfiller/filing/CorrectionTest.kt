package bg.taxfiller.filing

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.client.TaxEngineCorrectionWindows
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CorrectionPhase
import bg.taxfiller.filing.model.CorrectionWindow
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.security.Scopes
import com.sun.net.httpserver.HttpServer
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * PV20: a filed return is frozen (every write refused, reads change nothing) and is changed only by a corrective return:
 * a new case linked to the filed one, prefilled from it, one open at a time, started by whoever may prepare the return.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class CorrectionTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var windows: FakeCorrectionWindows

    @BeforeEach
    fun noWindow() {
        windows.window = null
    }

    private fun computation(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl = mvc.get("/v1/cases/$caseId/computation") { header("Authorization", auth) }

    private fun startCorrection(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl = mvc.post("/v1/cases/$caseId/corrections") { header("Authorization", auth) }

    private fun correctionState(
        caseId: UUID,
        auth: String,
    ): ResultActionsDsl = mvc.get("/v1/cases/$caseId/correction") { header("Authorization", auth) }

    private fun idOf(result: ResultActionsDsl): UUID =
        UUID.fromString(json.readTree(result.andReturn().response.contentAsString)["id"].asText())

    /** A complete, prepared case with its computation stored, marked filed by the owner in person. */
    private fun filedCase(owner: String): TaxCase {
        val case = completeCase(owner)
        val auth = bearer(owner)
        putAnswer(case.id, auth, "a").andExpect { status { isOk() } }
        val version = version(case.id)
        transition(case.id, auth, "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, auth, "prepared").andExpect { status { isOk() } }
        computation(case.id, auth).andExpect { status { isOk() } }
        transition(case.id, auth, "filed", version).andExpect { status { isOk() } }
        return cases.find(case.id)!!
    }

    /** The personal fields of a details response, to compare two cases' details. */
    private fun picked(result: ResultActionsDsl): List<String?> {
        val node = json.readTree(result.andReturn().response.contentAsString)["stored"]
        return listOf("firstName", "lastName", "egn", "iban", "address").map { node[it]?.asText() }
    }

    private fun historyCount(caseId: UUID): Int =
        jdbc
            .sql("select count(*) from case_history where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    private fun computationRows(caseId: UUID): Int =
        jdbc
            .sql("select count(*) from computation where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    @Test
    fun `the owner marks a prepared return filed with the reviewed result stored, and the mark is served`() {
        val owner = user()
        val case = filedCase(owner)

        case.status shouldBe "filed"
        case.filed!!.by.toString() shouldBe owner
        mvc.get("/v1/cases/${case.id}") { header("Authorization", bearer(owner)) }.andExpect {
            status { isOk() }
            jsonPath("$.status") { value("filed") }
            jsonPath("$.kind") { value("original") }
            jsonPath("$.filedBy") { value(owner) }
            jsonPath("$.filedAt") { exists() }
        }
        outbox("case.status_changed", case.id).last()["to"].asText() shouldBe "filed"
    }

    @Test
    fun `marking filed needs the stored result of the version and the owner in person`() {
        val owner = user()
        val case = completeCase(owner)
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "prepared").andExpect { status { isOk() } }
        // the missing list of ready_for_review stored the result: take it away to see the refusal
        jdbc.sql("delete from computation where case_id = ?").param(case.id).update()

        transition(case.id, bearer(owner), "filed").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("computation_missing") }
        }
        computation(case.id, bearer(owner)).andExpect { status { isOk() } }
        val accountant = delegated(owner, accountant(), Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.FILING_PREPARE)
        transition(case.id, accountant, "filed").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        statusOf(case.id) shouldBe "prepared"
        transition(case.id, bearer(owner), "filed").andExpect { status { isOk() } }
    }

    @Test
    fun `a filed return refuses every write and changes nothing on a read`() {
        val owner = user()
        val case = filedCase(owner)
        val auth = bearer(owner)
        val entries = historyCount(case.id)

        putAnswer(case.id, auth, "b").andExpect { jsonPath("$.code") { value("case_locked") } }
        putDetails(case.id, auth).andExpect { jsonPath("$.code") { value("case_locked") } }
        manual(auth, case.id, UUID.randomUUID(), "other", """{"description":"x"}""").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("case_locked") }
        }
        mvc
            .post("/v1/cases/${case.id}/restore") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"version":0}"""
            }.andExpect { jsonPath("$.code") { value("case_locked") } }
        CaseStatus.entries.forEach { to ->
            transition(case.id, auth, to.wire).andExpect { jsonPath("$.code") { value("illegal_transition") } }
        }

        // the engine now reports Q2 as not applying and a new pack: a read of a filed return tidies nothing
        engine.packVersion = "newer"
        jdbc
            .sql("insert into answer (case_id, question_key, value, answered_by) values (?, 'Q9', '\"x\"'::jsonb, ?)")
            .params(case.id, UUID.fromString(owner))
            .update()
        mvc.get("/v1/cases/${case.id}/interview") { header("Authorization", auth) }.andExpect { status { isOk() } }
        computation(case.id, auth).andExpect { jsonPath("$.caseVersion") { value(case.version) } }
        mvc.get("/v1/cases/${case.id}/missing") { header("Authorization", auth) }.andExpect { status { isOk() } }

        val after = cases.find(case.id)!!
        after.version shouldBe case.version
        after.status shouldBe "filed"
        after.rulePackVersion shouldBe case.rulePackVersion
        cases.obsoleteAnswerKeys(case.id) shouldBe emptySet()
        computationRows(case.id) shouldBe 1
        historyCount(case.id) shouldBe entries
    }

    @Test
    fun `a correction is a new case linked to the filed version, prefilled, and the one the person now works on`() {
        val owner = user()
        val original = filedCase(owner)
        val doc = UUID.randomUUID()
        // a typed document stored before filing (written straight into the frozen case for the test)
        jdbc
            .sql(
                """
                insert into item (id, case_id, document_id, doc_type, field_key, value, source, confirmed_by)
                values (?, ?, ?, 'other', 'description', '"x"'::jsonb, 'typed', ?)
                """.trimIndent(),
            ).params(UUID.randomUUID(), original.id, doc, UUID.fromString(owner))
            .update()

        val created = startCorrection(original.id, bearer(owner))
        created.andExpect {
            status { isCreated() }
            jsonPath("$.kind") { value("corrective") }
            jsonPath("$.status") { value("in_progress") }
            jsonPath("$.originalCaseId") { value(original.id.toString()) }
            jsonPath("$.originalVersion") { value(original.version) }
            jsonPath("$.version") { value(1) }
            jsonPath("$.taxYear") { value(2026) }
        }
        val correction = idOf(created)

        cases.answers(correction) shouldBe cases.answers(original.id)
        mvc.get("/v1/cases/$correction/details?reveal=egn") { header("Authorization", bearer(owner)) }.andExpect {
            status { isOk() }
            jsonPath("$.stored.lastName") { exists() }
        }
        val originalDetails = mvc.get("/v1/cases/${original.id}/details?reveal=egn") { header("Authorization", bearer(owner)) }
        val copiedDetails = mvc.get("/v1/cases/$correction/details?reveal=egn") { header("Authorization", bearer(owner)) }
        picked(copiedDetails) shouldBe picked(originalDetails)
        mvc.get("/v1/cases/$correction/documents") { header("Authorization", bearer(owner)) }.andExpect {
            jsonPath("$.documents[0].documentId") { value(doc.toString()) }
            jsonPath("$.documents[0].source") { value("TYPED") }
        }
        jdbc
            .sql(
                "select kind from case_history where case_id = ? order by seq",
            ).param(correction)
            .query(String::class.java)
            .list()
            .first() shouldBe
            "correction_started"
        mvc.get("/v1/cases/$correction/history") { header("Authorization", bearer(owner)) }.andExpect {
            jsonPath("$.complete") { value(true) }
        }
        outbox("case.created", correction).size shouldBe 1

        // the original stays filed and unchanged; opening the year now gives the correction
        cases.find(original.id)!!.status shouldBe "filed"
        cases.find(original.id)!!.version shouldBe original.version
        mvc
            .post("/v1/cases") {
                header("Authorization", bearer(owner))
                contentType = MediaType.APPLICATION_JSON
                content = """{"taxYear":2026}"""
            }.andExpect { jsonPath("$.id") { value(correction.toString()) } }
        mvc.get("/v1/cases") { header("Authorization", bearer(owner)) }.andExpect {
            jsonPath("$.length()") { value(2) }
            jsonPath("$[0].id") { value(correction.toString()) }
        }
        // the correction goes through the normal flow: it can be changed
        putAnswer(correction, bearer(owner), "b").andExpect { status { isOk() } }
    }

    @Test
    fun `one open correction per filed return, only of a filed return, and only of the latest one`() {
        val owner = user()
        val auth = bearer(owner)
        val original = filedCase(owner)
        val first = idOf(startCorrection(original.id, auth).andExpect { status { isCreated() } })

        startCorrection(original.id, auth).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("correction_already_open") }
        }
        startCorrection(first, auth).andExpect { jsonPath("$.code") { value("case_not_filed") } }
        correctionState(original.id, auth).andExpect {
            jsonPath("$.openCorrectionId") { value(first.toString()) }
            jsonPath("$.canStart") { value(false) }
            jsonPath("$.blockedBy") { value("correction_already_open") }
        }

        // abandoned: a new one may start, and the year falls back to the original
        transition(first, auth, "abandoned").andExpect { status { isOk() } }
        cases.currentOf(UUID.fromString(owner), "BG", 2026)!!.id shouldBe original.id
        val second = idOf(startCorrection(original.id, auth).andExpect { status { isCreated() } })

        // the second is filed: the original is no longer the latest return, the filed correction is corrected next
        transition(second, auth, "ready_for_review").andExpect { status { isOk() } }
        transition(second, auth, "prepared").andExpect { status { isOk() } }
        computation(second, auth).andExpect { status { isOk() } }
        transition(second, auth, "filed").andExpect { status { isOk() } }
        startCorrection(original.id, auth).andExpect { jsonPath("$.code") { value("not_latest_return") } }
        val third = idOf(startCorrection(second, auth).andExpect { status { isCreated() } })
        cases.find(third)!!.originalCaseId shouldBe second
    }

    @Test
    fun `the owner or a delegate with filing prepare for the year may start a correction, nobody else`() {
        val owner = user()
        val original = filedCase(owner)
        val accountant = accountant()

        startCorrection(original.id, bearer(user())).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        startCorrection(original.id, delegated(owner, accountant, Scopes.CASE_READ, Scopes.CASE_WRITE)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        val otherYear = "Bearer ${tokens.delegated(owner, accountant, setOf(Scopes.FILING_PREPARE), setOf(2025))}"
        startCorrection(original.id, otherYear).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("grant_year_mismatch") }
        }
        cases.currentOf(UUID.fromString(owner), "BG", 2026)!!.id shouldBe original.id

        val preparer = delegated(owner, accountant, Scopes.CASE_READ, Scopes.FILING_PREPARE)
        val created = startCorrection(original.id, preparer).andExpect { status { isCreated() } }
        val correction = cases.find(idOf(created))!!
        correction.taxpayerId.toString() shouldBe owner
        jdbc
            .sql("select actor_id from case_history where case_id = ? and seq = 1")
            .param(correction.id)
            .query(UUID::class.java)
            .single()
            .toString() shouldBe accountant
    }

    @Test
    fun `the correction state shows where today falls in the rule pack's window, conservatively when unknown`() {
        val owner = user()
        val auth = bearer(owner)
        val original = filedCase(owner)
        val today = LocalDate.now(ZoneId.of("Europe/Sofia"))
        val phaseFor = { window: CorrectionWindow? ->
            windows.window = window
            json.readTree(correctionState(original.id, auth).andReturn().response.contentAsString)
        }

        phaseFor(null).let {
            it["phase"].asText() shouldBe "unknown"
            it["noticeRequired"].asBoolean() shouldBe true
            it["window"].isNull shouldBe true
            it["canStart"].asBoolean() shouldBe true
        }
        phaseFor(CorrectionWindow(today, today.plusMonths(5), "ЗДДФЛ чл. 53, ал. 2", true)).let {
            it["phase"].asText() shouldBe "replaces_original"
            it["noticeRequired"].asBoolean() shouldBe false
            it["window"]["verify"].asBoolean() shouldBe true
        }
        phaseFor(CorrectionWindow(today.minusDays(1), today, "x", true))["phase"].asText() shouldBe "one_correction"
        phaseFor(CorrectionWindow(today.minusMonths(6), today.minusDays(1), "x", true)).let {
            it["phase"].asText() shouldBe "nra_procedure"
            it["noticeRequired"].asBoolean() shouldBe true
            // a phase never refuses: the person may still start, the notice tells them to check with the NRA
            it["canStart"].asBoolean() shouldBe true
        }
        startCorrection(original.id, auth).andExpect { status { isCreated() } }
    }

    @Test
    fun `a corrective case says what it corrects`() {
        val owner = user()
        val original = filedCase(owner)
        val correction = idOf(startCorrection(original.id, bearer(owner)))
        correctionState(correction, bearer(owner)).andExpect {
            status { isOk() }
            header { string("Cache-Control", "no-store") }
            jsonPath("$.kind") { value("corrective") }
            jsonPath("$.originalCaseId") { value(original.id.toString()) }
            jsonPath("$.originalVersion") { value(original.version) }
            jsonPath("$.blockedBy") { value("case_not_filed") }
        }
        correctionState(correction, bearer(user())).andExpect { status { isNotFound() } }
    }

    @Test
    fun `a write to the original after the correction started is still refused`() {
        val owner = user()
        val original = filedCase(owner)
        startCorrection(original.id, bearer(owner)).andExpect { status { isCreated() } }
        mvc
            .put("/v1/cases/${original.id}/answers/Q1") {
                header("Authorization", bearer(owner))
                contentType = MediaType.APPLICATION_JSON
                content = """{"value":"b"}"""
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("case_locked") }
            }
        cases.find(original.id)!!.status shouldBe "filed"
    }
}

/** The phase of a date in the window: both limits are the last day of their phase. */
class CorrectionPhaseTest {
    private val window = CorrectionWindow(LocalDate.parse("2027-04-30"), LocalDate.parse("2027-09-30"), "ЗДДФЛ чл. 53, ал. 2", true)

    @Test
    fun `replaced until the deadline, one correction until the limit, the NRA procedure after it`() {
        listOf("2027-01-10", "2027-04-30", "2027-05-01", "2027-09-30", "2027-10-01")
            .map { CorrectionPhase.on(window, LocalDate.parse(it)) } shouldContainExactly
            listOf(
                CorrectionPhase.REPLACES_ORIGINAL,
                CorrectionPhase.REPLACES_ORIGINAL,
                CorrectionPhase.ONE_CORRECTION,
                CorrectionPhase.ONE_CORRECTION,
                CorrectionPhase.NRA_PROCEDURE,
            )
        CorrectionPhase.on(null, LocalDate.parse("2027-01-10")) shouldBe CorrectionPhase.UNKNOWN
    }
}

/** The correction window read from tax-engine's rule pack with the caller's token; any failure is "no window". */
class TaxEngineCorrectionWindowsTest {
    private lateinit var server: HttpServer
    private val seenAuth = mutableListOf<String?>()
    private var body = ""
    private var status = 200

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/BG/2026/deadlines") {
            seenAuth.add(it.requestHeaders.getFirst("Authorization"))
            val bytes = body.toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(status, bytes.size.toLong())
            it.responseBody.use { out -> out.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun source() =
        TaxEngineCorrectionWindows(
            TaxEngineRestClient(RestClient.builder().baseUrl("http://127.0.0.1:${server.address.port}").build()),
            "annual_personal_return",
        )

    @Test
    fun `reads the window of the return rule for the year`() {
        body =
            engineDeadlines(
                "",
                """{"returnRule":"other","period":"2026","filingDeadline":"2027-01-01","correctionLimit":"2027-02-01",
                    "legalRef":"x","verify":true},
                   {"returnRule":"annual_personal_return","period":"2026","filingDeadline":"2027-04-30","correctionLimit":"2027-09-30",
                    "legalRef":"ЗДДФЛ чл. 53, ал. 2","verify":true}""",
            )
        source().windowOf(EngineJurisdiction("BG", 2026), "user-token") shouldBe
            CorrectionWindow(LocalDate.parse("2027-04-30"), LocalDate.parse("2027-09-30"), "ЗДДФЛ чл. 53, ал. 2", true)
        seenAuth.single() shouldBe "Bearer user-token"
    }

    @Test
    fun `no section, an unreadable date or a failing engine is no window`() {
        body = engineDeadlines("")
        source().windowOf(EngineJurisdiction("BG", 2026), "t") shouldBe null
        body =
            engineDeadlines(
                "",
                """{"returnRule":"annual_personal_return","period":"2026","filingDeadline":"soon","correctionLimit":"x",
                    "legalRef":"x","verify":true}""",
            )
        source().windowOf(EngineJurisdiction("BG", 2026), "t") shouldBe null
        // an answer not of the contract's shape (no taxYear, no pack header) is no window either
        body = """{"corrections":[]}"""
        source().windowOf(EngineJurisdiction("BG", 2026), "t") shouldBe null
        status = 500
        body = "{}"
        source().windowOf(EngineJurisdiction("BG", 2026), "t") shouldBe null
        source().windowOf(EngineJurisdiction("BG", 2025), "t") shouldBe null
    }
}
