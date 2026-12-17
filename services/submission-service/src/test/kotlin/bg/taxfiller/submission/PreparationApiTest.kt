package bg.taxfiller.submission

import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import bg.taxfiller.submission.repository.PreparationRepository
import bg.taxfiller.submission.service.SnapshotHasher
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class PreparationApiTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var filing: FakeFilingClient

    @Autowired lateinit var repository: PreparationRepository

    @Autowired lateinit var hasher: SnapshotHasher

    @BeforeEach
    fun reset() = filing.reset()

    private fun user() = UUID.randomUUID().toString()

    private fun bearer(sub: String) = "Bearer ${tokens.user(sub)}"

    private fun delegated(
        client: String,
        accountant: String = UUID.randomUUID().toString(),
        scopes: Set<String> = setOf(Scopes.FILING_PREPARE, Scopes.CASE_READ),
        years: Set<Int> = setOf(2026),
    ) = "Bearer ${tokens.delegated(client, accountant, scopes, years)}"

    private fun prepare(
        caseId: UUID,
        version: Int,
        auth: String,
        key: String? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/preparations") {
            header("Authorization", auth)
            key?.let { header("Idempotency-Key", it) }
            contentType = MediaType.APPLICATION_JSON
            content = """{"caseId":"$caseId","caseVersion":$version}"""
        }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    private fun count(caseId: UUID) =
        jdbc
            .sql("select count(*) from preparation where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    @Test
    fun `a complete case is prepared, stored with its snapshot and served back`() {
        val owner = user()
        val caseId = filing.add(owner)

        val bearer = bearer(owner) // one token: a second one differs once the clock moves on a second
        val created = body(prepare(caseId, 3, bearer).andExpect { status { isCreated() } })
        created["caseId"].asText() shouldBe caseId.toString()
        created["caseVersion"].asInt() shouldBe 3
        created["taxYear"].asInt() shouldBe 2026
        created["currency"].asText() shouldBe "EUR"
        created["rulePackVersion"].asText() shouldBe "2026.0.4"
        created["status"].asText() shouldBe "prepared"
        created["createdBy"].asText() shouldBe owner
        created.has("snapshot") shouldBe false
        val id = created["id"].asText()

        body(mvc.get("/v1/preparations/$id") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }) shouldBe created
        val listed =
            body(mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } })
        listed["preparations"].map { it["id"].asText() } shouldBe listOf(id)

        val row = repository.find(UUID.fromString(id))!!
        row.taxpayerSub.toString() shouldBe owner
        val stored = json.readTree(row.snapshot)
        stored["computation"] shouldBe filing.cases[caseId]!!.computation
        stored["caseVersion"].asInt() shouldBe 3
        stored.has("corrective") shouldBe false
        row.snapshotSha256 shouldBe hasher.sha256(stored)
        filing.tokensSeen.all { it == bearer.removePrefix("Bearer ") } shouldBe true
    }

    @Test
    fun `a corrective return is marked in its snapshot (PV20)`() {
        val owner = user()
        val caseId = filing.add(owner) { corrective = true }
        val id = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })["id"].asText()
        val stored = json.readTree(repository.find(UUID.fromString(id))!!.snapshot)
        stored["corrective"].asBoolean() shouldBe true
    }

    @Test
    fun `the rule pack checksum of the computation is stored on the preparation and served`() {
        val owner = user()
        val checksum = "ab".repeat(32)
        val caseId =
            filing.add(owner) {
                computation = (SampleData.computation().deepCopy<JsonNode>() as ObjectNode).put("packChecksum", checksum)
            }

        val created = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })
        created["rulePackChecksum"].asText() shouldBe checksum
        created["rulePackVersion"].asText() shouldBe "2026.0.4"

        jdbc
            .sql("select rule_pack_checksum from preparation where id = ?")
            .param(UUID.fromString(created["id"].asText()))
            .query(String::class.java)
            .single() shouldBe checksum
    }

    @Test
    fun `a computation without a checksum leaves the column and the field empty`() {
        val owner = user()
        val caseId = filing.add(owner)

        val created = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })
        created["rulePackChecksum"].isNull shouldBe true
        repository.find(UUID.fromString(created["id"].asText()))!!.rulePackChecksum shouldBe null
    }

    @Test
    fun `a delegate with the scope and the year prepares, the audit actor is the accountant`() {
        val client = user()
        val accountant = user()
        val caseId = filing.add(client)

        val created =
            body(prepare(caseId, 3, delegated(client, accountant)).andExpect { status { isCreated() } })
        created["createdBy"].asText() shouldBe accountant
        repository.find(UUID.fromString(created["id"].asText()))!!.taxpayerSub.toString() shouldBe client
    }

    @Test
    fun `a delegate without filing prepare, or for another year, gets 403 with the reason and nothing is stored`() {
        val client = user()
        val caseId = filing.add(client)

        prepare(caseId, 3, delegated(client, scopes = setOf(Scopes.CASE_READ))).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        prepare(caseId, 3, delegated(client, years = setOf(2025))).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("grant_year_mismatch") }
        }
        count(caseId) shouldBe 0
    }

    @Test
    fun `a case filing-service reports without an owner is 404, whoever asks`() {
        val owner = user()
        val caseId = filing.add(owner) { anonymous = true }
        prepare(caseId, 3, bearer(owner)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        count(caseId) shouldBe 0
    }

    @Test
    fun `another user's case is 404, as is their preparation`() {
        val owner = user()
        val stranger = user()
        val caseId = filing.add(owner)

        prepare(caseId, 3, bearer(stranger)).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("case_not_found") }
        }
        val id = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })["id"].asText()

        // the stranger cannot learn that a preparation for this case and version exists
        prepare(caseId, 3, bearer(stranger)).andExpect { status { isNotFound() } }
        mvc.get("/v1/preparations/$id") { header("Authorization", bearer(stranger)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("preparation_not_found") }
        }
        mvc.get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer(stranger)) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", bearer(stranger)) }.andExpect { status { isNotFound() } }
        mvc
            .get(
                "/v1/preparations?caseId=${UUID.randomUUID()}",
            ) { header("Authorization", bearer(stranger)) }
            .andExpect { status { isNotFound() } }
        mvc.get("/v1/preparations/${UUID.randomUUID()}") { header("Authorization", bearer(owner)) }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `a case that is not complete is 409 case_not_complete`() {
        val owner = user()
        val caseId = filing.add(owner) { missing = 2 }
        prepare(caseId, 3, bearer(owner)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_not_complete") }
        }
        count(caseId) shouldBe 0
    }

    @Test
    fun `engine errors are 422 computation_has_errors with the issues listed`() {
        val owner = user()
        val issues =
            """[{"severity":"WARNING","code":"just_a_warning","refs":[]},
                {"severity":"ERROR","code":"abroad_needs_accountant","refs":["answer:S1"]},
                {"severity":"ERROR","code":"answer_missing","refs":[]}]"""
        val caseId = filing.add(owner) { computation = SampleData.computation(issues = issues) }
        val problem =
            body(
                prepare(caseId, 3, bearer(owner)).andExpect {
                    status { isUnprocessableEntity() }
                    jsonPath("$.code") { value("computation_has_errors") }
                },
            )
        problem["errors"].map { it["field"].asText() to it["code"].asText() } shouldBe
            listOf("answer:S1" to "abroad_needs_accountant", "computation" to "answer_missing")
        count(caseId) shouldBe 0
    }

    @Test
    fun `a warning alone does not block`() {
        val owner = user()
        val caseId =
            filing.add(owner) { computation = SampleData.computation(issues = """[{"severity":"WARNING","code":"w","refs":[]}]""") }
        prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } }
    }

    @Test
    fun `a changed case version is 409 case_changed`() {
        val owner = user()
        val caseId = filing.add(owner) { version = 5 }
        prepare(caseId, 3, bearer(owner)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("case_changed") }
        }
        count(caseId) shouldBe 0
    }

    @Test
    fun `filing or the engine not answering is 502 upstream_unavailable and nothing is stored`() {
        val owner = user()
        val caseId = filing.add(owner)
        filing.down = true
        prepare(caseId, 3, bearer(owner)).andExpect {
            status { isBadGateway() }
            jsonPath("$.code") { value("upstream_unavailable") }
        }
        count(caseId) shouldBe 0
    }

    @Test
    fun `the same case and version returns the existing preparation with 200`() {
        val owner = user()
        val caseId = filing.add(owner)
        val first = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })

        // even when filing is down or the case moved on, the stored preparation is returned unchanged
        filing.down = true
        filing.cases[caseId]!!.version = 4
        val second = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isOk() } })
        second shouldBe first
        count(caseId) shouldBe 1
    }

    @Test
    fun `the same Idempotency-Key and body returns the same preparation, a key for another case is 409`() {
        val owner = user()
        val caseId = filing.add(owner)
        val otherCase = filing.add(owner)
        val first = body(prepare(caseId, 3, bearer(owner), "key-123456").andExpect { status { isCreated() } })
        val second = body(prepare(caseId, 3, bearer(owner), "key-123456").andExpect { status { isOk() } })
        second["id"].asText() shouldBe first["id"].asText()

        prepare(otherCase, 3, bearer(owner), "key-123456").andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("idempotency_key_reused") }
        }
        count(otherCase) shouldBe 0
        // a different user may use the same key text
        val other = user()
        prepare(filing.add(other), 3, bearer(other), "key-123456").andExpect { status { isCreated() } }
    }

    @Test
    fun `a new version of the case gets its own preparation, both are listed newest first`() {
        val owner = user()
        val caseId = filing.add(owner)
        val v3 = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })["id"].asText()
        filing.cases[caseId]!!.version = 4
        val v4 = body(prepare(caseId, 4, bearer(owner)).andExpect { status { isCreated() } })["id"].asText()

        val listed = body(mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", bearer(owner)) })
        listed["preparations"].map { it["id"].asText() } shouldBe listOf(v4, v3)
    }

    @Test
    fun `an owner with no preparation gets an empty list`() {
        val owner = user()
        val caseId = filing.add(owner)
        val listed =
            body(mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } })
        listed["preparations"].size() shouldBe 0
    }

    @Test
    fun `bad input is 400 and no token is 401`() {
        val owner = user()
        val caseId = filing.add(owner)
        prepare(caseId, 3, bearer(owner), "short").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        mvc
            .post("/v1/preparations") {
                header("Authorization", bearer(owner))
                contentType = MediaType.APPLICATION_JSON
                content = """{"caseId":"$caseId"}"""
            }.andExpect { status { isBadRequest() } }
        mvc.get("/v1/preparations") { header("Authorization", bearer(owner)) }.andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        mvc.get("/v1/preparations?caseId=nope") { header("Authorization", bearer(owner)) }.andExpect { status { isBadRequest() } }
        mvc
            .post("/v1/preparations") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"caseId":"$caseId","caseVersion":3}"""
            }.andExpect { status { isUnauthorized() } }
        mvc.get("/v1/preparations/${UUID.randomUUID()}").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/preparations/${UUID.randomUUID()}/form.pdf").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `a stored preparation cannot be changed or removed`() {
        val owner = user()
        val caseId = filing.add(owner)
        val id = UUID.fromString(body(prepare(caseId, 3, bearer(owner)))["id"].asText())

        runCatching { jdbc.sql("update preparation set tax_year = 1999 where id = ?").param(id).update() }.isFailure shouldBe true
        runCatching { jdbc.sql("update preparation set snapshot = '{}'::jsonb where id = ?").param(id).update() }.isFailure shouldBe true
        runCatching { jdbc.sql("delete from preparation where id = ?").param(id).update() }.isFailure shouldBe true
        runCatching { jdbc.sql("truncate preparation").update() }.isFailure shouldBe true
        repository.find(id)!!.taxYear shouldBe 2026

        // and the code has no way to try: the repository offers insert and reads only
        PreparationRepository::class.java.methods
            .map { it.name }
            .sorted() shouldBe
            listOf("find", "findByCaseVersion", "findByKey", "insert", "listForCase")
    }

    @Test
    fun `a person who is not self-insured is offered electronic, paper and post`() {
        val owner = user()
        val caseId = filing.add(owner)
        val created = body(prepare(caseId, 3, bearer(owner)))
        created["channels"].map { it.asText() } shouldBe listOf("electronic", "paper", "post")
        created["electronicOnly"].asBoolean() shouldBe false
        created["electronicOnlyReason"].isNull shouldBe true
    }

    @Test
    fun `a self-insured person is offered the electronic route only, with the reason, on every read`() {
        val owner = user()
        val caseId = filing.add(owner) { computation = SampleData.computation(selfInsured = true) }
        val created = body(prepare(caseId, 3, bearer(owner)).andExpect { status { isCreated() } })
        created["channels"].map { it.asText() } shouldBe listOf("electronic")
        created["electronicOnly"].asBoolean() shouldBe true
        created["electronicOnlyReason"].asText() shouldBe "self_insured_electronic_only"
        val id = created["id"].asText()
        val read = body(mvc.get("/v1/preparations/$id") { header("Authorization", bearer(owner)) })
        read["channels"].map { it.asText() } shouldBe listOf("electronic")
        val listed = body(mvc.get("/v1/preparations?caseId=$caseId") { header("Authorization", bearer(owner)) })
        listed["preparations"][0]["electronicOnly"].asBoolean() shouldBe true
    }

    @Test
    fun `the download has the PDF headers, is checked on every request and is the same each time`() {
        val owner = user()
        val caseId = filing.add(owner)
        val id = body(prepare(caseId, 3, bearer(owner)))["id"].asText()

        val response =
            mvc
                .get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer(owner)) }
                .andExpect {
                    status { isOk() }
                    header { string("Cache-Control", "private, no-store") }
                    header { string("Content-Disposition", "attachment; filename=\"form-2001-2026.pdf\"") }
                    content { contentType(MediaType.APPLICATION_PDF) }
                }.andReturn()
                .response
        String(response.contentAsByteArray, 0, 5, Charsets.ISO_8859_1) shouldStartWith "%PDF-"
        val again =
            mvc
                .get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer(owner)) }
                .andReturn()
                .response.contentAsByteArray
        again.contentEquals(response.contentAsByteArray) shouldBe true

        // a delegate who lost the scope is refused on the very next request
        mvc.get("/v1/preparations/$id/form.pdf") { header("Authorization", delegated(owner, scopes = setOf(Scopes.CASE_READ))) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        mvc.get("/v1/preparations/$id/form.pdf") { header("Authorization", delegated(owner)) }.andExpect { status { isOk() } }
    }

    @Test
    fun `the declaration sheets are filled from filing with the caller's token, only when forms 2005 or 2006 are attached`() {
        val owner = user()
        val plain = filing.add(owner)
        val plainId = body(prepare(plain, 3, bearer(owner)))["id"].asText()
        mvc.get("/v1/preparations/$plainId/form.pdf") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
        filing.declarationCalls shouldBe emptyList()

        val withChildren =
            filing.add(owner) {
                computation = SampleData.computation(extra = mapOf("attachments" to "[${SampleData.attachment("2005", "15")}]"))
                declaration = SampleData.declaration()
            }
        val id = body(prepare(withChildren, 3, bearer(owner)))["id"].asText()
        filing.tokensSeen.clear()
        val bearer = bearer(owner)
        val pdf =
            mvc
                .get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsByteArray
        filing.declarationCalls shouldBe listOf(withChildren)
        filing.tokensSeen shouldBe listOf(bearer.removePrefix("Bearer "))
        val text =
            org.apache.pdfbox.Loader
                .loadPDF(pdf)
                .use {
                    org.apache.pdfbox.text
                        .PDFTextStripper()
                        .getText(it)
                }
        text.contains(SampleData.firstChild.personalId!!) shouldBe true

        // filing not answering leaves the sheets blank; the PDF is still served
        filing.down = true
        mvc.get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
    }

    private fun pdfText(pdf: ByteArray): String =
        org.apache.pdfbox.Loader
            .loadPDF(pdf)
            .use {
                org.apache.pdfbox.text
                    .PDFTextStripper()
                    .getText(it)
            }

    @Test
    fun `Appendix 10 prints the spouse and the home address read from filing with the caller's token, only when the reliefs are claimed`() {
        val owner = user()
        val plain = filing.add(owner)
        val plainId = body(prepare(plain, 3, bearer(owner)))["id"].asText()
        mvc.get("/v1/preparations/$plainId/form.pdf") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
        filing.partiesCalls shouldBe emptyList()

        val claimed =
            filing.add(owner) {
                computation = SampleData.appendix10()
                parties = SampleData.parties()
            }
        val id = body(prepare(claimed, 3, bearer(owner)))["id"].asText()
        filing.tokensSeen.clear()
        val bearer = bearer(owner)
        val pdf =
            mvc
                .get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsByteArray
        filing.partiesCalls shouldBe listOf(claimed)
        filing.tokensSeen shouldBe listOf(bearer.removePrefix("Bearer "))
        val text = pdfText(pdf).replace(Regex("\\s+"), " ")
        text.contains(SampleData.SPOUSE_EGN) shouldBe true
        text.contains("Тестоград") shouldBe true
        text.contains("ул. Пробна 7") shouldBe true

        // the snapshot never holds them
        val stored =
            mvc
                .get("/v1/preparations/$id") { header("Authorization", bearer(owner)) }
                .andReturn()
                .response.contentAsString
        stored.contains(SampleData.SPOUSE_EGN) shouldBe false
        stored.contains("Тестоград") shouldBe false

        // filing not answering leaves blank lines; the PDF is still served
        filing.down = true
        val blank =
            mvc
                .get("/v1/preparations/$id/form.pdf") { header("Authorization", bearer(owner)) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsByteArray
        val blankText = pdfText(blank).replace(Regex("\\s+"), " ")
        blankText.contains("Тестоград") shouldBe false
        blankText.contains("Данните не можаха да се прочетат") shouldBe true
    }
}
