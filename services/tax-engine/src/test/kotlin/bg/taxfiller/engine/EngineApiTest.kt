package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

@TestConfiguration
class EngineTokenConfig {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier("tax-engine")
}

@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class EngineApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    @Test
    fun `calls without a token are refused`() {
        mvc
            .post("/v1/BG/2026/interview/next") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `next returns the first question with both languages`() {
        mvc
            .post("/v1/BG/2026/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect {
                status { isOk() }
                jsonPath("$.question.key") { value("S1") }
                jsonPath("$.question.type") { value("MULTI") }
                jsonPath("$.question.text.bg") { exists() }
                jsonPath("$.question.text.en") { exists() }
                jsonPath("$.question.options[6].exclusive") { value(true) }
                jsonPath("$.done") { value(false) }
                jsonPath("$.packVersion") { value("2026.7.0") }
            }
    }

    @Test
    fun `next carries the outcome at the end of the none path`() {
        mvc
            .post("/v1/BG/2026/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{"S1":["none"],"S2":"yes","S5":["pension"],"S6":"yes","S7":["none"]}}"""
            }.andExpect {
                status { isOk() }
                jsonPath("$.done") { value(true) }
                jsonPath("$.question") { value(null) }
                jsonPath("$.outcome.key") { value("abroad_pension") }
                jsonPath("$.outcome.needsReturn") { value(true) }
                jsonPath("$.outcome.reason") { value("handoff") }
                jsonPath("$.outcomeQuestion") { value("S6") }
                jsonPath("$.outcome.verify") { value(true) }
                jsonPath("$.outcome.title.bg") { exists() }
                jsonPath("$.outcome.text.en") { exists() }
            }
    }

    @Test
    fun `next follows the answers sent with the call`() {
        mvc
            .post("/v1/BG/2026/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{"S1":["employed"],"S2":"yes","S7":["none"],"S3":"no"}}"""
            }.andExpect {
                jsonPath("$.question.key") { value("E1") }
                jsonPath("$.progress.answered") { value(4) }
            }
    }

    @Test
    fun `next with at shows that earlier question and its previous`() {
        mvc
            .post("/v1/BG/2026/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{"S1":["employed"],"S2":"yes","S3":"no"},"at":"S2"}"""
            }.andExpect {
                jsonPath("$.question.key") { value("S2") }
                jsonPath("$.previous") { value("S1") }
            }
    }

    @Test
    fun `validate reports a stable code`() {
        mvc
            .post("/v1/BG/2026/interview/validate") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"key":"S2","value":"maybe"}"""
            }.andExpect {
                jsonPath("$.valid") { value(false) }
                jsonPath("$.code") { value("not_an_option") }
            }
    }

    @Test
    fun `an unsupported tax year is a clean 404`() {
        mvc
            .post("/v1/BG/1999/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("tax_year_not_supported") }
            }
    }

    @Test
    fun `health is open and the question list needs a token`() {
        mvc.get("/actuator/health").andExpect { status { isOk() } }
        mvc.get("/v1/BG/2026/questions").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/BG/2026/questions") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.blocks[0].key") { value("situation") }
        }
    }
}
