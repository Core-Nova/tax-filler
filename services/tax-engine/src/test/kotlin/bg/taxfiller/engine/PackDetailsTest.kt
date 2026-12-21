package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** The details schema of a pack (CY10): `details.yaml` served country-neutrally, in the order of the file. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class PackDetailsTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    @Test
    fun `the Bulgarian pack serves its details schema with its version`() {
        mvc.get("/v1/BG/2026/details") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.country") { value("BG") }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.packVersion") { value(PackPaths.of(2026).let { RulePack.load(it).version }) }
            jsonPath("$.schemaVersion") { value(1) }
            jsonPath("$.fields[0].key") { value("firstName") }
            jsonPath("$.fields[3].key") { value("egn") }
            jsonPath("$.fields[3].type") { value("identifier") }
            jsonPath("$.fields[3].identifier") { value("personal_id") }
            jsonPath("$.fields[3].sealed") { value(true) }
            jsonPath("$.fields[3].options") { doesNotExist() }
            jsonPath("$.fields[?(@.key == 'children')].maxItems") { value(20) }
            jsonPath("$.fields[?(@.key == 'children')].fields[*]") { value(hasSize<Any>(11)) }
        }
    }

    @Test
    fun `BG 2025 serves the same schema since 2025_1_1 (CY11)`() {
        mvc.get("/v1/BG/2025/details") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.taxYear") { value(2025) }
            jsonPath("$.packVersion") { value(PackPaths.of(2025).let { RulePack.load(it).version }) }
            jsonPath("$.schemaVersion") { value(1) }
            jsonPath("$.fields[3].key") { value("egn") }
            jsonPath("$.fields[?(@.key == 'iban')].validator") { value("domestic_iban") }
            jsonPath("$.fields[?(@.key == 'children')].fields[*]") { value(hasSize<Any>(11)) }
        }
    }

    @Test
    fun `V35 both Bulgarian packs mark their health questions and detail, and serve the marks`() {
        listOf(2025, 2026).forEach { year ->
            mvc.get("/v1/BG/$year/details") { header("Authorization", bearer()) }.andExpect {
                status { isOk() }
                val details = "$.fields[?(@.key == 'details')].fields[?(@.key == '%s')].dataCategory"
                jsonPath(details.format("children.disabled_count")) { value("health") }
                jsonPath(details.format("children.count")) { value(hasSize<Any>(0)) }
            }
            val body = mvc.get("/v1/BG/$year/questions") { header("Authorization", bearer()) }.andReturn().response
            val questions = ObjectMapper().readTree(body.contentAsByteArray)["questions"]
            val marked = questions.filter { it.has("dataCategory") }
            marked.map { it["key"].asText() } shouldBe listOf("L2", "L3")
            marked.forEach { q ->
                q["dataCategory"].asText() shouldBe "health"
                q["noneValues"].map { it.asText() } shouldBe listOf("no")
            }
        }
    }

    @Test
    fun `a call needs a token and a pack that exists`() {
        mvc.get("/v1/BG/2026/details").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/BG/1999/details") { header("Authorization", bearer()) }.andExpect { status { isNotFound() } }
    }
}
