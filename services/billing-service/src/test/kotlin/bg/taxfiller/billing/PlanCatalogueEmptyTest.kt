package bg.taxfiller.billing

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** V31: no plan configured (the shipped `application.yml`): the catalogue is empty and nothing can be bought. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WITHDRAWAL_ONLY])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class PlanCatalogueEmptyTest : BillingTestBase() {
    @Test
    fun `with no plan configured the list is empty and a purchase is refused`() {
        val sub = someone()
        val who = Member(sub, "", tokens.user(sub))
        get("plans", who).let {
            it.status shouldBe 200
            it.body!!["items"].toList().shouldBeEmpty()
        }
        create("plan-purchases", who, mapOf("planKey" to "test-plan")).let {
            it.status shouldBe 400
            it.body!!["errors"][0]["code"].asText() shouldBe "unknown_plan"
        }
        inFirm(sub) { jdbc.sql("select count(*) from plan_purchase").query(Int::class.java).single() } shouldBe 0
    }
}
