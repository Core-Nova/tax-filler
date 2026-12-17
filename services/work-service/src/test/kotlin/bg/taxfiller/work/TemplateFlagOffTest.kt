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

/** `firm.work` on, `firm.templates` at its registry default (off): the library's routes answer 404, the rest of the service works. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class TemplateFlagOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `the templates routes are 404 with the flag off while jobs still answer`() {
        val firm = someone()
        val token = tokens.member(someone(), firm, listOf("partner"))
        mvc
            .get("/v1/templates") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .get("/v1/templates/fields") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 404
        mvc
            .post("/v1/jobs/${someone()}/templates/${someone()}/apply") {
                header("Authorization", "Bearer $token")
            }.andReturn()
            .response.status shouldBe
            404
        mvc
            .get("/v1/jobs") { header("Authorization", "Bearer $token") }
            .andReturn()
            .response.status shouldBe 200
    }
}
