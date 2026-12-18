package bg.taxfiller.work

import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put

/** `firm.work` on, `firm.reports` at its registry default (off): the capacity settings routes answer 404, the rest of the service works. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class CapacitySettingsFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the capacity settings routes are 404 with the flag off while the capacity report still answers`() {
        val token = tokens.member(someone(), someone(), listOf("partner"))
        mvc
            .get("/v1/capacity/settings") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .put("/v1/capacity/settings/default") {
                header("Authorization", "Bearer $token")
                contentType = org.springframework.http.MediaType.APPLICATION_JSON
                content = """{"weeklyHours":30}"""
            }.andReturn()
            .response.status shouldBe 404
        mvc
            .get(
                "/v1/capacity?from=2026-12-07&to=2026-12-13",
            ) { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe
            200
    }
}
