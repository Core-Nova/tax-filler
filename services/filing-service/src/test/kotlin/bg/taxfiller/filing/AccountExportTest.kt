package bg.taxfiller.filing

import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.NewRequestItem
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CorrectionRepository
import bg.taxfiller.filing.repository.DocumentRequestRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.HttpHeaders
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.util.UUID

/** M14: `GET /users/me/export` gives the owner their cases, answers, opened details, document values and computation. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class AccountExportTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    private fun export(auth: String): ResultActionsDsl = mvc.get("/v1/users/me/export") { header("Authorization", auth) }

    private fun addItem(
        case: TaxCase,
        owner: String,
        source: String,
    ): UUID {
        val doc = UUID.randomUUID()
        items.replaceForDocument(
            case.id,
            DocumentValues(doc, "sb_45_1", source, mapOf("employer_name" to "Тест ЕООД")),
            UUID.fromString(owner),
        )
        return doc
    }

    @Autowired lateinit var items: ItemRepository

    @Autowired lateinit var requests: DocumentRequestRepository

    @Autowired lateinit var corrections: CorrectionRepository

    @Test
    fun `the owner gets cases with answers, decrypted details, document values and the last computation`() {
        val owner = user()
        val case = newCase(owner)
        putAnswer(case.id, bearer(owner)).andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner)).andExpect { status { isOk() } }
        val doc = addItem(case, owner, "typed")
        jdbc
            .sql(
                "insert into computation (case_id, case_version, rule_pack_version, result) values (?, 1, 'test', '{\"tax\":{\"result\":\"12.00\"}}'::jsonb)",
            ).param(case.id)
            .update()

        val raw =
            export(bearer(owner))
                .andExpect {
                    status { isOk() }
                    header { string(HttpHeaders.CACHE_CONTROL, "no-store") }
                    jsonPath("$.cases.length()") { value(1) }
                    jsonPath("$.cases[0].id") { value(case.id.toString()) }
                    jsonPath("$.cases[0].taxYear") { value(2026) }
                    jsonPath("$.cases[0].currency") { value("EUR") }
                    jsonPath("$.cases[0].answers.Q1") { value("b") }
                    jsonPath("$.cases[0].documents[0].documentId") { value(doc.toString()) }
                    jsonPath("$.cases[0].documents[0].source") { value("TYPED") }
                    jsonPath("$.cases[0].documents[0].fields.employer_name") { value("Тест ЕООД") }
                    jsonPath("$.cases[0].computation.result.tax.result") { value("12.00") }
                }.andReturn()
                .response
                .getContentAsString(Charsets.UTF_8)

        // the personal number, IBAN and address come back opened, not as stored ciphertext
        val stored =
            jdbc
                .sql(
                    "select egn_enc, iban_enc, address_enc from taxpayer_details where case_id = ?",
                ).param(case.id)
                .query()
                .singleRow()
        val body = json.readTree(raw)["cases"][0]["details"]
        body["egn"].asText().length shouldBe 10
        body["iban"].asText().startsWith("BG") shouldBe true
        body["address"].asText() shouldBe "гр. Примерград, ул. Тестова 1"
        stored.values.forEach { raw shouldNotContain it.toString() }
    }

    @Test
    fun `the export has the history with values, the correction link and the document requests, and a change names a role only`() {
        val owner = user()
        val accountant = accountant()
        val case = newCase(owner)
        val delegate = delegated(owner, accountant, Scopes.CASE_READ, Scopes.CASE_WRITE)
        putAnswer(case.id, bearer(owner), "a").andExpect { status { isOk() } }
        putAnswer(case.id, delegate, "b").andExpect { status { isOk() } }
        val asker = UUID.randomUUID()
        requests.create(case.id, asker, listOf(NewRequestItem("donation", "The receipt of May")), Instant.parse("2027-01-10T08:00:00Z"))
        setStatus(case.id, CaseStatus.FILED)
        val correction = corrections.insert(cases.find(case.id)!!)!!

        val answer = export(bearer(owner)).andExpect { status { isOk() } }.andReturn()
        val raw = answer.response.getContentAsString(Charsets.UTF_8)
        val exported = json.readTree(raw)["cases"].associateBy { it["id"].asText() }
        val original = exported.getValue(case.id.toString())
        val changes = original["history"].filter { it["kind"].asText() == "answer_set" }
        changes.map { it["after"].asText() } shouldBe listOf("a", "b")
        changes.last()["before"].asText() shouldBe "a"
        changes.map { it["actorRole"].asText() } shouldBe listOf("owner", "delegate")
        raw shouldNotContain accountant
        original["kind"].asText() shouldBe "original"
        val request = original["documentRequests"].single()
        request["requestedBy"].asText() shouldBe asker.toString()
        request["items"].single()["note"].asText() shouldBe "The receipt of May"

        val corrective = exported.getValue(correction.toString())
        corrective["kind"].asText() shouldBe "corrective"
        corrective["originalCaseId"].asText() shouldBe case.id.toString()
        corrective["originalVersion"].asInt() shouldBe version(case.id)
    }

    @Test
    fun `a user without cases gets an empty list and another user's data is never included`() {
        val me = user()
        val other = user()
        val theirs = newCase(other)
        putAnswer(theirs.id, bearer(other)).andExpect { status { isOk() } }
        export(bearer(me)).andExpect {
            status { isOk() }
            jsonPath("$.cases.length()") { value(0) }
        }
        val mine = newCase(me)
        val raw = export(bearer(me)).andReturn().response.contentAsString
        raw shouldNotContain theirs.id.toString()
        raw.contains(mine.id.toString()) shouldBe true
    }

    @Test
    fun `a delegate is refused even with every scope, and a missing token is 401`() {
        val client = user()
        newCase(client)
        export(delegated(client, accountant(), "case:read", "documents:read")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/users/me/export").andExpect { status { isUnauthorized() } }
    }
}
