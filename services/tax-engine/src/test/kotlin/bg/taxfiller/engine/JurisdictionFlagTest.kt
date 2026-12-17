package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/**
 * `jurisdiction.bg_enabled` off (CY07): BG is no longer listed by `GET /v1/jurisdictions` (no default either), but its
 * pack is still served, so existing cases keep working and testers with a targeted flag could use it.
 */
@SpringBootTest(properties = ["taxfiller.engine.registry.flags.disabled=jurisdiction.bg_enabled"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class JurisdictionFlagTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun bearer() = "Bearer ${tokens.user("user-flag")}"

    @Test
    fun `a country whose flag is off is hidden from the listing but still served`() {
        mvc.get("/v1/jurisdictions") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.jurisdictions.length()") { value(0) }
            jsonPath("$.default") { doesNotExist() }
        }
        mvc
            .post("/v1/BG/2026/interview/next") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isOk() } }
    }
}
