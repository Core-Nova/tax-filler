package bg.taxfiller.billing

import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** Every other billing flag on, `billing.withdrawal` at its registry default (off): the plan routes (purchases, the catalogue, the V37 service-call and staff routes and the V40 staff lists) answer 404 and nothing is stored. */
@SpringBootTest(
    properties = [
        CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, BILLING_ON, TEST_PLAN_PRICE, TEST_PLAN_TERM, TEST_PLAN_CURRENCY, TEST_PLAN_TERMS,
        TEST_PLAN_TEXTS, TEST_TRADER,
    ],
)
@AutoConfigureMockMvc
@Import(TestBeans::class)
class PlanPurchaseFlagOffTest : BillingTestBase() {
    @Test
    fun `with the flag off the plan routes answer 404`() {
        val sub = someone()
        val who = Member(sub, "", tokens.user(sub))
        get("plan-purchases", who).status shouldBe 404
        get("plans", who).status shouldBe 404
        create("plan-purchases", who, mapOf("planKey" to "test-plan")).status shouldBe 404
        post("plan-purchases/${someone()}/withdrawal", who, WITHDRAWAL_STATEMENT).status shouldBe 404
        // V37: the service-call and staff routes too, keyed on the account in the path
        val client = "taxfiller-filing-service"
        val filing = Member(client, "", tokens.service(client, setOf(Scopes.PLAN_PERFORMANCE_WRITE), "billing-service"))
        post("internal/accounts/$sub/plan-purchases/${someone()}/performance", filing, emptyMap<String, Any>()).status shouldBe 404
        // V40: the prepared-return route too
        val prepared = mapOf("taxYear" to 2026, "country" to "BG", "preparedAt" to "2026-12-21T10:00:00Z")
        post("internal/accounts/$sub/plan-purchases/performance", filing, prepared).status shouldBe 404
        val admin = Member(someone(), "", tokens.user(someone(), setOf(Role.ADMIN)))
        post("admin/accounts/$sub/plan-purchases/${someone()}/refund-payment", admin, mapOf("reference" to "TRF-1")).status shouldBe 404
        // V40: the staff lists too
        get("admin/accounts/$sub/plan-purchases", admin).status shouldBe 404
        get("admin/plan-refunds", admin).status shouldBe 404
        // V42: the plan's terms, the confirmation, ending the contract and the check before a deletion
        get("plans/test-plan/terms/2026-12", who).status shouldBe 404
        get("plan-purchases/closing-check", who).status shouldBe 404
        get("plan-purchases/${someone()}/confirmation", who).status shouldBe 404
        post("plan-purchases/${someone()}/termination", who, emptyMap<String, Any>()).status shouldBe 404
        inFirm(sub) { jdbc.sql("select count(*) from plan_purchase").query(Int::class.java).single() } shouldBe 0
    }
}
