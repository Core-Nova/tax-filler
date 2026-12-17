package bg.taxfiller.insights

import bg.taxfiller.insights.config.InsightsFlagGate
import bg.taxfiller.insights.model.FeatureFlags
import bg.taxfiller.insights.service.FirmPermissions
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.BearerAuthFilter
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.get

/**
 * AC04 follow-up: `ws` is a firm only with `ws_roles`. A token with `ws` and no `ws_roles` (an accountant's own solo
 * workspace) behaves exactly like a token with no `ws`: the flag is not targeted by that id and no firm data is reachable.
 */
class SoloWorkspaceTest : InsightsTestBase() {
    @Autowired lateinit var firmPermissions: FirmPermissions

    private val workspace = someone()

    private fun principal(
        ws: String?,
        wsRoles: Set<String>,
    ) = Principal(someone(), null, emptySet(), emptySet(), emptySet(), null, null, ws = ws, wsRoles = wsRoles)

    private fun targetedFirm(principal: Principal): String? {
        var seen: String? = "unset"
        val flags =
            FeatureFlags { _, firmId, _ ->
                seen = firmId
                true
            }
        val request = MockHttpServletRequest().apply { setAttribute(BearerAuthFilter.PRINCIPAL, principal) }
        InsightsFlagGate(flags).preHandle(request, MockHttpServletResponse(), Any())
        return seen
    }

    @Test
    fun `the flag is targeted by ws only when ws_roles is present`() {
        targetedFirm(principal(workspace, setOf("partner"))) shouldBe workspace
        targetedFirm(principal(workspace, emptySet())) shouldBe null
        targetedFirm(principal(null, emptySet())) shouldBe null
    }

    @Test
    fun `a ws without ws_roles reaches no firm data, like a token with no ws`() {
        val solo = "Bearer ${tokens.member(someone(), workspace, emptyList())}"
        val none = "Bearer ${tokens.user(someone())}"
        listOf(solo, none).forEach { bearer ->
            mvc.get("/v1/today/${someone()}") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
        }
    }

    @Test
    fun `a second permission on the firm is never granted to a ws without ws_roles`() {
        firmPermissions.decide(principal(workspace, emptySet()), Permission.CLIENT_RESTRICTED_READ) shouldBe false
    }
}
