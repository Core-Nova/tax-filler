package bg.taxfiller.notification

import bg.taxfiller.notification.config.NotificationsFlagGate
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.security.Principal
import bg.taxfiller.security.TestTokens
import bg.taxfiller.web.BearerAuthFilter
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.util.UUID

/**
 * AC04 follow-up: `ws` is a firm only with `ws_roles`. A token with `ws` and no `ws_roles` (an accountant's own solo
 * workspace) behaves exactly like a token with no `ws`: the flag is not targeted by that id, the firm controls are not
 * found and the preferences carry no firm scope.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, NoticeTestBeans::class)
class SoloWorkspaceTest {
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

    private val workspace = UUID.randomUUID().toString()

    private fun principal(
        ws: String?,
        wsRoles: Set<String>,
    ) = Principal(UUID.randomUUID().toString(), null, emptySet(), emptySet(), emptySet(), null, null, ws = ws, wsRoles = wsRoles)

    private fun targetedFirm(principal: Principal): String? {
        var seen: String? = "unset"
        val request =
            MockHttpServletRequest(
                "GET",
                "/v1/notifications/controls",
            ).apply { setAttribute(BearerAuthFilter.PRINCIPAL, principal) }
        val flags =
            FeatureFlags { _, firmId ->
                seen = firmId
                true
            }
        NotificationsFlagGate(flags).preHandle(request, MockHttpServletResponse(), Any())
        return seen
    }

    @Test
    fun `the flag is targeted by ws only when ws_roles is present`() {
        targetedFirm(principal(workspace, setOf("partner"))) shouldBe workspace
        targetedFirm(principal(workspace, emptySet())) shouldBe null
        targetedFirm(principal(null, emptySet())) shouldBe null
    }

    private fun preferences(token: String): String =
        mvc
            .get("/v1/notifications/preferences") { header("Authorization", "Bearer $token") }
            .andExpect { status { isOk() } }
            .andReturn()
            .response.contentAsString

    @Test
    fun `a ws without ws_roles has no firm controls and no firm scope in the preferences, like no ws`() {
        val solo = "Bearer ${tokens.member(UUID.randomUUID().toString(), workspace, emptyList())}"
        mvc.get("/v1/notifications/controls") { header("Authorization", solo) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/notifications/firm-defaults") { header("Authorization", solo) }.andExpect { status { isNotFound() } }
        val own = UUID.randomUUID().toString()
        preferences(tokens.member(own, workspace, emptyList())) shouldBe preferences(tokens.user(own))
    }
}
