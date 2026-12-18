package bg.taxfiller.engine

import bg.taxfiller.engine.controller.LegacyYearController
import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.security.TestTokens
import bg.taxfiller.web.versioning.DeprecationHeaders
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.LocalDate

/**
 * The jurisdiction paths (CY05): `/v1/{country}/{year}/...` select the pack by country and year, an unknown country is
 * 404 `jurisdiction_not_supported`, and the year-only paths are a deprecated BG alias with the same answers plus
 * `Deprecation` and `Sunset` headers.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class JurisdictionApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private val json = ObjectMapper()

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    private fun post(
        path: String,
        body: String,
    ) = mvc.post(path) {
        header("Authorization", bearer())
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    @Test
    fun `the country in the path selects the pack and lower case is accepted`() {
        mvc.get("/v1/bg/2026/questions") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.taxYear") { value(2026) }
            header { doesNotExist(DeprecationHeaders.DEPRECATION) }
        }
    }

    @Test
    fun `a country without packs is 404 jurisdiction_not_supported on every path`() {
        listOf("XQ", "bgx", "12").forEach { country ->
            mvc.get("/v1/$country/2026/questions") { header("Authorization", bearer()) }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("jurisdiction_not_supported") }
            }
        }
        post("/v1/XQ/2026/compute", """{"answers":{}}""").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("jurisdiction_not_supported") }
        }
        mvc.get("/v1/XQ/2026/deadlines") { header("Authorization", bearer()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("jurisdiction_not_supported") }
        }
    }

    @Test
    fun `a known country in a year without a pack stays tax_year_not_supported`() {
        post("/v1/BG/1999/interview/next", """{"answers":{}}""").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("tax_year_not_supported") }
        }
    }

    @Test
    fun `the pack header gives currency, languages and version`() {
        mvc.get("/v1/BG/2026/pack") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.country") { value("BG") }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.currency") { value("EUR") }
            jsonPath("$.languages[0]") { value("bg") }
            jsonPath("$.packChecksum") { value(PackChecksum.of(PackPaths.of(2026))) }
        }
        mvc.get("/v1/BG/2026/pack").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the year-only alias answers like BG and says it is deprecated`() {
        val body = """{"answers":{}}"""
        val alias =
            post("/v1/2026/interview/next", body)
                .andExpect {
                    status { isOk() }
                    header { string(DeprecationHeaders.DEPRECATION, deprecation()[DeprecationHeaders.DEPRECATION]!!) }
                    header { string(DeprecationHeaders.SUNSET, deprecation()[DeprecationHeaders.SUNSET]!!) }
                }.andReturn()
                .response.contentAsString
        val current =
            post("/v1/BG/2026/interview/next", body)
                .andExpect { header { doesNotExist(DeprecationHeaders.SUNSET) } }
                .andReturn()
                .response.contentAsString
        json.readTree(alias) shouldBe json.readTree(current)
    }

    @Test
    fun `every year-only path of the alias is still served with the deprecation headers`() {
        val gets = listOf("/v1/2026/questions", "/v1/2026/deadlines", "/v1/2026/documents/fields/sb_45_5")
        gets.forEach { path ->
            mvc.get(path) { header("Authorization", bearer()) }.andExpect {
                status { isOk() }
                header { exists(DeprecationHeaders.SUNSET) }
            }
        }
        val posts = listOf("interview/validate", "documents/required", "compute", "validate", "missing")
        posts.forEach { op ->
            val body = if (op == "interview/validate") """{"key":"S2","value":"yes"}""" else """{"answers":{}}"""
            post("/v1/2026/$op", body).andExpect {
                status { isOk() }
                header { exists(DeprecationHeaders.DEPRECATION) }
            }
        }
    }

    @Test
    fun `the estimate takes an optional country`() {
        val body = """{"taxYear":2026,"country":"BG","employmentTaxable":"18000.00","employmentTaxWithheld":"1800.00"}"""
        mvc
            .post("/v1/estimate") {
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect {
                status { isOk() }
                jsonPath("$.currency") { value("EUR") }
            }
        mvc
            .post("/v1/estimate") {
                contentType = MediaType.APPLICATION_JSON
                content = body.replace("\"BG\"", "\"XQ\"")
            }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("jurisdiction_not_supported") }
            }
    }

    @Test
    fun `the sunset is after the deprecation and not yet past`() {
        val since = LocalDate.parse(LegacyYearController.SINCE)
        val sunset = LocalDate.parse(LegacyYearController.SUNSET)
        sunset shouldNotBe since
        since.plusDays(DEPRECATION_DAYS) shouldBe sunset
    }

    private fun deprecation(): Map<String, String> =
        DeprecationHeaders.of(
            LocalDate.parse(LegacyYearController.SINCE),
            LocalDate.parse(LegacyYearController.SUNSET),
        )

    private companion object {
        const val DEPRECATION_DAYS = 90L
    }
}
