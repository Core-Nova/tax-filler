package bg.taxfiller.engine

import bg.taxfiller.engine.config.JurisdictionConfig
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.MethodSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.yaml.snakeyaml.Yaml

/**
 * CY21: XT, the fictional test country, is served by this service with no change to its code. Its adapter and its pack
 * (`rulepacks/XT/2026`) are in jurisdictions/xt, which is on the test class path only (`testRuntimeOnly`); the only
 * switch is configuration, `ENGINE_COUNTRIES=BG,XT`. The registry rows go to a schema of their own, so the other tests
 * never see XT registered.
 */
@SpringBootTest(properties = ["taxfiller.engine.countries=BG,XT", "taxfiller.engine.registry.flags.enabled=portal.return_summary"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class XtCountryTest {
    companion object {
        private val schema = EngineTestDatabase.fresh()
        private val mapper = ObjectMapper().registerKotlinModule()
        private val key = JurisdictionKey.of("XT", 2026)

        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { EngineTestDatabase.url(schema) }
            registry.add("spring.flyway.default-schema") { schema }
        }

        /** The XT golden cases (`src/test/resources/golden/XT/2026`). */
        @JvmStatic
        fun goldenCases(): List<GoldenCase> =
            PathMatchingResourcePatternResolver()
                .getResources("classpath:golden/XT/2026/*.yaml")
                .sortedBy { it.filename }
                .map { res ->
                    val tree: Any = res.inputStream.use { Yaml().load(it.reader(Charsets.UTF_8)) }
                    mapper.convertValue(tree, GoldenCase::class.java)
                }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var computations: ComputationService

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    private fun post(
        path: String,
        body: String,
    ): ResultActionsDsl =
        mvc.post(path) {
            header("Authorization", bearer())
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun json(result: ResultActionsDsl): JsonNode = mapper.readTree(result.andReturn().response.contentAsString)

    @Test
    fun `the pack header is XT's own, with the ISO test currency and its own language first`() {
        mvc.get("/v1/xt/2026/pack") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.country") { value("XT") }
            jsonPath("$.currency") { value("XTS") }
            jsonPath("$.languages.length()") { value(2) }
            jsonPath("$.languages[0]") { value("qaa") }
            jsonPath("$.languages[1]") { value("en") }
            jsonPath("$.packVersion") { value("2026.0.1") }
        }
    }

    @Test
    fun `the interview runs on the XT questions and ends on the pack's outcome`() {
        json(post("/v1/XT/2026/interview/next", """{"answers":{}}"""))["question"]["key"].asText() shouldBe "W1"
        json(post("/v1/XT/2026/interview/next", """{"answers":{"W1":"yes"}}"""))["question"]["key"].asText() shouldBe "W2"
        val done = json(post("/v1/XT/2026/interview/next", """{"answers":{"W1":"no","W2":"10.00"}}"""))
        done["done"].asBoolean() shouldBe true
        done["outcome"]["key"].asText() shouldBe "no_wages"
        done["obsolete"].map { it.asText() } shouldBe listOf("W2")
        post("/v1/XT/2026/interview/validate", """{"key":"W2","value":"-1"}""").andExpect { jsonPath("$.valid") { value(false) } }
    }

    @Test
    fun `documents, compute, validate and missing go through the XT adapter`() {
        val required = json(post("/v1/XT/2026/documents/required", """{"answers":{"W1":"yes"}}"""))
        required["documents"].map { it["docType"].asText() } shouldBe listOf("xt_wage_statement")
        required["documents"][0]["availableFrom"].asText() shouldBe "2027-02-28"
        required["documents"][0]["portalKind"].asText() shouldBe "certificate"
        required["documents"][0]["why"]["qaa"].asText() shouldBe "[[Shows your wages and the tax withheld.]]"
        mvc.get("/v1/XT/2026/payment") { header("Authorization", bearer()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("payment_not_defined") }
        }
        mvc.get("/v1/XT/2026/documents/fields/xt_wage_statement") { header("Authorization", bearer()) }.andExpect {
            jsonPath("$.scanned") { value(true) }
        }
        val case = """{"answers":{"W1":"yes","W2":"1000.00","W3":"300.00"}}"""
        val computed = json(post("/v1/XT/2026/compute", case))
        computed["taxDue"].asText() shouldBe "100.00"
        computed["currency"].asText() shouldBe "XTS"
        val validation = json(post("/v1/XT/2026/validate", case))
        validation["currency"].asText() shouldBe "XTS"
        validation["issues"].size() shouldBe 0
        val missing = json(post("/v1/XT/2026/missing", case))
        missing["missing"].map { it["key"].asText() } shouldContain "xt_wage_statement"
        val wrong = json(post("/v1/XT/2026/validate", """{"answers":{"W1":"yes","W2":"10.00","W3":"20.00"}}"""))
        wrong["issues"][0]["code"].asText() shouldBe "withheld_exceeds_wages"
        wrong["issues"][0]["severity"].asText() shouldBe "ERROR"
    }

    @Test
    fun `every text the XT pack sends is a LocalText in the pack's languages, its own language included (CY19)`() {
        val step = json(post("/v1/XT/2026/interview/next", """{"answers":{}}"""))["question"]
        step["text"]["qaa"].asText() shouldBe "[[Did you earn wages in 2026?]]"
        step["text"]["en"].asText() shouldBe "Did you earn wages in 2026?"
        step["text"].has("bg") shouldBe false
        step["options"][0]["label"].fieldNames().asSequence().toList() shouldBe listOf("qaa", "en")
        val required = json(post("/v1/XT/2026/documents/required", """{"answers":{"W1":"yes"}}"""))
        required["documents"][0]["title"]["qaa"].asText() shouldBe "[[Wage statement]]"
        val wrong = json(post("/v1/XT/2026/validate", """{"answers":{"W1":"yes","W2":"10.00","W3":"20.00"}}"""))
        wrong["issues"][0]["text"]["qaa"].asText() shouldBe "[[The tax withheld is more than the wages.]]"
        val missing = json(post("/v1/XT/2026/missing", """{"answers":{"W1":"yes","W2":"1000.00","W3":"300.00"}}"""))
        val document = missing["missing"].first { it["key"].asText() == "xt_wage_statement" }["reason"]
        // the engine has no wording of its own in qaa: English wording, the pack's qaa title
        document["qaa"].asText() shouldBe "A document is missing: [[Wage statement]]"
        document["en"].asText() shouldBe "A document is missing: Wage statement"
        document.has("bg") shouldBe false
    }

    @Test
    fun `the anonymous estimate takes the XT country and answers in XTS`() {
        val body = """{"taxYear":2026,"country":"XT","employmentTaxable":"1000.00","employmentTaxWithheld":"50.00"}"""
        val estimate =
            json(
                mvc.post("/v1/estimate") {
                    contentType = MediaType.APPLICATION_JSON
                    content = body
                },
            )
        estimate["currency"].asText() shouldBe "XTS"
        estimate["result"].asText().toBigDecimal().compareTo("50.00".toBigDecimal()) shouldBe 0
    }

    @Test
    fun `the registry serves XT but the listing hides it until a jurisdiction flag exists for it`() {
        val listed = json(mvc.get("/v1/jurisdictions") { header("Authorization", bearer()) })
        listed["jurisdictions"].map { it["country"].asText() } shouldContain "BG"
        listed["jurisdictions"].map { it["country"].asText() } shouldNotContain "XT"
        JurisdictionConfig().jurisdictionRegistry("BG,XT").countries() shouldBe listOf(CountryCode.of("BG"), CountryCode.of("XT"))
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("goldenCases")
    fun `XT golden case matches its expected values`(case: GoldenCase) {
        assertEquals("engineering", case.status)
        val computation = computations.compute(key, case.input)
        val json = mapper.valueToTree<JsonNode>(computation.document)
        case.expected.forEach { (pointer, value) ->
            val node = json.at(pointer)
            assertFalse(node.isMissingNode, "${case.name}: no value at $pointer")
            assertEquals(value, node.asText(), "${case.name}: $pointer")
        }
        case.issueCodes?.let { computation.issues.map { it.code }.sorted() shouldBe it.sorted() }
    }

    @Test
    fun `there are XT golden cases`() {
        (goldenCases().size >= 2) shouldBe true
    }
}
