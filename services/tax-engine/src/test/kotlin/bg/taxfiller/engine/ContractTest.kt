package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import java.nio.file.Files
import java.nio.file.Path

/**
 * The served API against `contracts/openapi/tax-engine.yaml`: the same operations in both directions,
 * and every field the contract requires of a 200 response is in the real response. Schemas are read
 * as they are written, so a field renamed in the contract but not in the code (or the reverse) fails here.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class ContractTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired
    @field:Qualifier("requestMappingHandlerMapping")
    lateinit var mapping: RequestMappingHandlerMapping

    private val json = ObjectMapper()

    private val contract: JsonNode by lazy { ObjectMapper(YAMLFactory()).readTree(contractFile().toFile()) }

    @Test
    fun `every operation of the contract is served and every served route is in the contract`() {
        servedOperations() shouldBe contractOperations()
    }

    @Test
    fun `responses carry every field the contract requires`() {
        missingFields(
            "/v1/{country}/{year}/interview/next",
            "post",
            postJson("/v1/BG/2026/interview/next", """{"answers":{}}"""),
        ).shouldBeEmpty()
        missingFields("/v1/{country}/{year}/questions", "get", getWithToken("/v1/BG/2026/questions")).shouldBeEmpty()
        missingFields("/v1/{country}/{year}/deadlines", "get", getWithToken("/v1/BG/2026/deadlines")).shouldBeEmpty()
        missingFields(
            "/v1/{country}/{year}/compute",
            "post",
            postJson("/v1/BG/2026/compute", EMPLOYEE_WITH_CHILD),
        ).shouldBeEmpty()
        missingFields(
            "/v1/{country}/{year}/documents/required",
            "post",
            postJson("/v1/BG/2026/documents/required", """{"answers":{}}"""),
        ).shouldBeEmpty()
        missingFields("/v1/estimate", "post", postJson("/v1/estimate", ESTIMATE, token = false)).shouldBeEmpty()
    }

    @Test
    fun `the checksum of the pack files is in the questions, the interview and the computation`() {
        val checksum = PackChecksum.of(PackPaths.of(2026))
        getWithToken("/v1/BG/2026/questions")
            .andExpect { jsonPath("$.packChecksum") { value(checksum) } }
        postJson("/v1/BG/2026/interview/next", """{"answers":{}}""")
            .andExpect { jsonPath("$.packChecksum") { value(checksum) } }
        postJson("/v1/BG/2026/compute", EMPLOYEE_WITH_CHILD)
            .andExpect { jsonPath("$.packChecksum") { value(checksum) } }
    }

    // springdoc's own `/v3/api-docs` (test classpath only, AX03) is not part of the API.
    private fun servedOperations(): Set<String> =
        mapping.handlerMethods
            .filterValues { !it.beanType.name.startsWith("org.springdoc") }
            .keys
            .flatMap { info ->
                info.methodsCondition.methods.flatMap { method ->
                    info.patternValues.map { "${method.name} $it" }
                }
            }.filter { it.contains(" /v1/") }
            .toSet()

    private fun contractOperations(): Set<String> =
        contract
            .path("paths")
            .fields()
            .asSequence()
            .filter { it.key.startsWith("/v1/") }
            .flatMap { (path, item) ->
                item
                    .fieldNames()
                    .asSequence()
                    .filter { it in HTTP_METHODS }
                    .map { "${it.uppercase()} $path" }
            }.toSet()

    /** Required fields of the 200 response of [method] [template], resolved through `$ref`. */
    private fun requiredFields(
        template: String,
        method: String,
    ): List<String> {
        val schema =
            contract
                .path("paths")
                .path(template)
                .path(method)
                .path("responses")
                .path("200")
                .path("content")
                .path("application/json")
                .path("schema")
        val resolved = resolve(schema)
        val required = resolved.path("required").map { it.asText() }
        check(required.isNotEmpty()) { "$method $template: the contract lists no required fields" }
        return required
    }

    private fun resolve(schema: JsonNode): JsonNode {
        val ref = schema.path("\$ref").asText("")
        return if (ref.isEmpty()) schema else contract.at(ref.removePrefix("#"))
    }

    /** Checks that the response is 200 and returns the contract fields missing from its body. */
    private fun missingFields(
        template: String,
        method: String,
        result: ResultActionsDsl,
    ): List<String> {
        result.andExpect { status { isOk() } }
        val body = json.readTree(result.andReturn().response.contentAsString)
        return requiredFields(template, method).filterNot { body.has(it) }
    }

    private fun postJson(
        path: String,
        body: String,
        token: Boolean = true,
    ): ResultActionsDsl =
        mvc.post(path) {
            if (token) header("Authorization", "Bearer ${tokens.user("user-1")}")
            contentType = MediaType.APPLICATION_JSON
            content = body
        }

    private fun getWithToken(path: String): ResultActionsDsl = mvc.get(path) { header("Authorization", "Bearer ${tokens.user("user-1")}") }

    companion object {
        private val HTTP_METHODS = setOf("get", "post", "put", "patch", "delete")
        private const val EMPLOYEE_WITH_CHILD =
            """{"packVersion":"2026.0.4",
                "answers":{"S1":["employed"],"S2":"yes","E1":"1","S3":"yes","S4":"no","L1":"no","L2":"no",
                           "L3":"no","L4":"no","L5":"no","L6":"no","L7":"no","L8":"no","L9":"no","L10":"no"},
                "items":[{"id":"item-1","docType":"sb_45_1","source":"TYPED",
                          "fields":{"taxable_income":"18000.00","tax_withheld":"1800.00"}}],
                "details":{"children.count":"1"}}"""
        private const val ESTIMATE =
            """{"taxYear":2026,"employmentTaxable":"18000.00","employmentTaxWithheld":"1800.00","children":1}"""

        /** The contract file, found by walking up from the working directory (the module folder under Gradle). */
        private fun contractFile(): Path =
            generateSequence(Path.of("").toAbsolutePath()) { it.parent }
                .map { it.resolve("contracts/openapi/tax-engine.yaml") }
                .firstOrNull { Files.isRegularFile(it) }
                ?: error("contracts/openapi/tax-engine.yaml not found above the working directory")
    }
}
