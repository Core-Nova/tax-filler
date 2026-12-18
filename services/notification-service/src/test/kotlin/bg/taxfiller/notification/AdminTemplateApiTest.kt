package bg.taxfiller.notification

import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.service.AdminTemplateService
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.hasItems
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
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
import java.util.UUID

/**
 * X18: the admin panel's e-mail templates over HTTP. Preview uses the templates' synthetic sample values only; the test
 * send goes to the caller's own address from the recipient directory, is limited to five an hour, and never shows or
 * logs the address. Both routes are ADMIN only and answer 404 while `admin.email_templates` is off.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class AdminTemplateApiTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var flags: FakeFlags

    @Autowired lateinit var directory: FakeDirectory

    @Autowired lateinit var sender: CapturingEmailSender

    @BeforeEach
    fun on() {
        flags.on = true
        flags.off.clear()
        directory.real = null
        sender.sent.clear()
    }

    @AfterEach
    fun off() {
        flags.off.clear()
        directory.real = null
    }

    private fun admin(id: UUID = UUID.randomUUID()) = "Bearer ${tokens.user(id.toString(), setOf(Role.TAX_USER, Role.ADMIN))}"

    private fun staffOf(role: Role) = "Bearer ${tokens.user(UUID.randomUUID().toString(), setOf(Role.TAX_USER, role))}"

    @Test
    fun `the list names every template with its languages, category and sample values`() {
        mvc.get("/v1/admin/templates") { header("Authorization", admin()) }.andExpect {
            status { isOk() }
            jsonPath("$.items[*].name") { value(hasItems("verify_email", "password_reset")) }
            jsonPath("$.items[?(@.name == 'verify_email')].locales[0]") { value(hasItems("bg")) }
            jsonPath("$.items[?(@.name == 'verify_email')].locales[1]") { value(hasItems("en")) }
            jsonPath("$.items[?(@.name == 'password_reset')].category") { value(hasItems("security")) }
        }
    }

    @Test
    fun `a preview is the rendered sample mail in either language`() {
        mvc.get("/v1/admin/templates/verify_email/bg") { header("Authorization", admin()) }.andExpect {
            status { isOk() }
            jsonPath("$.locale") { value("bg") }
            jsonPath("$.subject") { isNotEmpty() }
            jsonPath("$.html") { value(containsString("Потвърди имейла")) }
            jsonPath("$.text") { value(containsString("http")) }
        }
        mvc.get("/v1/admin/templates/verify_email/en") { header("Authorization", admin()) }.andExpect {
            status { isOk() }
            jsonPath("$.text") { value(containsString("Confirm your email")) }
        }
    }

    @Test
    fun `an unknown template or language is 404`() {
        mvc.get("/v1/admin/templates/nope/bg") { header("Authorization", admin()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("template_not_found") }
        }
        mvc.get("/v1/admin/templates/verify_email/de") { header("Authorization", admin()) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("locale_not_found") }
        }
    }

    @Test
    fun `only an admin in person may read or send, and no token is 401`() {
        for (role in listOf(Role.SUPPORT, Role.ANALYST, Role.TAX_USER)) {
            mvc.get("/v1/admin/templates") { header("Authorization", staffOf(role)) }.andExpect { status { isForbidden() } }
            mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", staffOf(role)) }.andExpect {
                status { isForbidden() }
            }
        }
        mvc.get("/v1/admin/templates").andExpect { status { isUnauthorized() } }
        mvc.post("/v1/admin/templates/verify_email/en/test-send").andExpect { status { isUnauthorized() } }
        assertTrue(sender.sent.isEmpty())
    }

    @Test
    fun `the flag off makes every route 404 and sends nothing`() {
        flags.off.add(FeatureFlags.ADMIN_EMAIL_TEMPLATES)
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("admin-flag@example.test", null)
        mvc.get("/v1/admin/templates") { header("Authorization", admin()) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/admin/templates/verify_email/en") { header("Authorization", admin()) }.andExpect { status { isNotFound() } }
        mvc
            .post(
                "/v1/admin/templates/verify_email/en/test-send",
            ) { header("Authorization", admin(id)) }
            .andExpect { status { isNotFound() } }
        assertTrue(sender.sent.isEmpty())
    }

    @Test
    fun `a test send goes to the caller's own verified address with a test mark, and the answer does not show it`() {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("admin-own@example.test", null)
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin(id)) }.andExpect {
            status { isOk() }
            jsonPath("$.status") { value("sent") }
            content { string(not(containsString("example.test"))) }
        }
        val mail = sender.to("admin-own@example.test").single()
        assertTrue(mail.subject.startsWith(AdminTemplateService.PREFIX))
        assertEquals("1", mail.headers[AdminTemplateService.MARK])
        assertTrue(mail.text.contains("Confirm your email"))
    }

    @Test
    fun `an account without a verified address gets 409 and nothing is sent`() {
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin()) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("no_verified_address") }
        }
        assertTrue(sender.sent.isEmpty())
    }

    @Test
    fun `identity being away is 503 address_unavailable and a failing provider is 502`() {
        directory.real = RecipientDirectory { throw RecipientDirectoryUnavailableException("identity_unreachable", silent = true) }
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin()) }.andExpect {
            status { isServiceUnavailable() }
            jsonPath("$.code") { value("address_unavailable") }
        }
        directory.real = null
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("admin-fail@example.test", null)
        sender.failuresLeft.set(1)
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin(id)) }.andExpect {
            status { isBadGateway() }
            jsonPath("$.code") { value("send_failed") }
        }
    }

    @Test
    fun `five test sends an hour per admin, then 429, and another admin is not affected`() {
        val id = UUID.randomUUID()
        directory.points[id] = ContactPoints("admin-rate@example.test", null)
        repeat(AdminTemplateService.LIMIT) {
            mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin(id)) }.andExpect { status { isOk() } }
        }
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin(id)) }.andExpect {
            status { isTooManyRequests() }
            jsonPath("$.code") { value("rate_limited") }
        }
        assertEquals(AdminTemplateService.LIMIT, sender.to("admin-rate@example.test").size)
        val other = UUID.randomUUID()
        directory.points[other] = ContactPoints("admin-other@example.test", null)
        mvc.post("/v1/admin/templates/verify_email/en/test-send") { header("Authorization", admin(other)) }.andExpect { status { isOk() } }
        assertFalse(sender.to("admin-other@example.test").isEmpty())
    }
}
