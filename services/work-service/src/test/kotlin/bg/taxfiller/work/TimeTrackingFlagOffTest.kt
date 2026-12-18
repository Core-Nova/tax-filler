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
import org.springframework.test.web.servlet.post

/** `firm.work` on, `firm.time_tracking` at its registry default (off): its routes answer 404 and time entries work as before. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class TimeTrackingFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the timer, settings and values are 404 while the entries of the week still answer`() {
        val token = tokens.member(someone(), someone(), listOf("partner"))
        listOf("/v1/timer", "/v1/time-settings", "/v1/time-values?from=2026-01-01&to=2026-01-31").forEach { path ->
            mvc
                .get(path) { header("Authorization", "Bearer $token") }
                .andReturn()
                .response.status shouldBe 404
        }
        mvc
            .post("/v1/timer/start") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .get("/v1/time-entries") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 200
    }
}
