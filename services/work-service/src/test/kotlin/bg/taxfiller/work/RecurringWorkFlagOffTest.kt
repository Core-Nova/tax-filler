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

/** `firm.work` on, `firm.recurring_work` at its registry default (off): the job-template routes answer 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class RecurringWorkFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the job-template routes are 404 with the flag off`() {
        val token = tokens.member(someone(), someone(), listOf("partner"))
        mvc
            .get("/v1/job-templates") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .post("/v1/job-templates/generate") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .get("/v1/job-templates/${someone()}") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
    }
}
