package bg.taxfiller.billing

import bg.taxfiller.billing.config.BillingFlagGate
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

/**
 * AC04 follow-up: `ws` is a firm only with `ws_roles`. A token with `ws` and no `ws_roles` (an accountant's own solo
 * workspace) behaves exactly like a token with no `ws` on the firm routes: the flag is not targeted by that id and no
 * firm data is reachable. The client slots (AC08) are per workspace by design and are not part of this.
 */
class SoloWorkspaceTest : BillingTestBase() {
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
        BillingFlagGate(flags).preHandle(request, MockHttpServletResponse(), Any())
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
            mvc.get("/v1/invoices") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
            mvc.get("/v1/extra-work") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
            mvc.post("/v1/extra-work") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
            mvc.post("/v1/invoices") { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
        }
    }
}
