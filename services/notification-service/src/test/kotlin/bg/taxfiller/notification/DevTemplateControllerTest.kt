package bg.taxfiller.notification

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

private fun databaseProperties(registry: DynamicPropertyRegistry) {
    registry.add("spring.datasource.url") { TestDatabase.url }
    registry.add("spring.flyway.default-schema") { TestDatabase.schema }
}

@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@Import(TestBeans::class)
class DevTemplateControllerTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `lists the templates`() {
        mvc.get("/dev/templates").andExpect {
            status { isOk() }
            jsonPath("$[*].name") { value(org.hamcrest.Matchers.hasItems("verify_email", "password_reset")) }
            // alphabetical: account_inactivity_warning (V17) comes first
            jsonPath("$[0].name") { value("account_inactivity_warning") }
            jsonPath("$[0].locales[0]") { value("bg") }
            jsonPath("$[0].locales[1]") { value("en") }
            jsonPath("$[0].params[0].kind") { value("date") }
        }
    }

    @Test
    fun `renders html and text with sample params in both languages`() {
        mvc.get("/dev/templates/verify_email/bg").andExpect {
            status { isOk() }
            content { contentTypeCompatibleWith("text/html") }
            content { string(org.hamcrest.Matchers.containsString("Потвърди имейла")) }
            content { string(org.hamcrest.Matchers.containsString("#4338CA")) }
        }
        mvc.get("/dev/templates/verify_email/en?format=txt").andExpect {
            status { isOk() }
            content { contentTypeCompatibleWith("text/plain") }
            content { string(org.hamcrest.Matchers.containsString("Confirm your email")) }
        }
    }

    @Test
    fun `the password reset template is previewed in both languages`() {
        mvc.get("/dev/templates/password_reset/bg").andExpect {
            status { isOk() }
            content { string(org.hamcrest.Matchers.containsString("30 минути")) }
        }
        mvc.get("/dev/templates/password_reset/en?format=txt").andExpect {
            status { isOk() }
            content { string(org.hamcrest.Matchers.containsString("reset-password?token=")) }
        }
    }

    @Test
    fun `unknown template or locale is 404`() {
        mvc.get("/dev/templates/nope/bg").andExpect { status { isNotFound() } }
        mvc.get("/dev/templates/verify_email/de").andExpect { status { isNotFound() } }
    }
}

@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class DevTemplateControllerAbsentTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `the preview does not exist without the dev or local profile`() {
        mvc.get("/dev/templates").andExpect { status { isNotFound() } }
        mvc.get("/dev/templates/verify_email/bg").andExpect { status { isNotFound() } }
    }
}
