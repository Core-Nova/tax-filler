package bg.taxfiller.practice

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/**
 * `firm.practice` on, `firm.crm` and `firm.service_catalogue` at their default (off): leads, related people and the ready-made services
 * answer 404, the rest works and pinned facts have no limit.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class CrmFlagOffTest : PracticeTestBase() {
    @Test
    fun `with firm crm off the pipeline and related people are not there`() {
        val partner = partner(newFirm())
        get("leads", partner).status shouldBe 404
        get("related-people", partner).status shouldBe 404
        create("leads", partner, mapOf("name" to "Prospect Example", "kind" to "company")).status shouldBe 404
        get("clients", partner).status shouldBe 200
    }

    @Test
    fun `with firm crm off pinned facts have no limit`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        (1..11).forEach { create("facts", partner, mapOf("clientId" to client.id, "text" to "Example fact $it")).status shouldBe 201 }
    }

    @Test
    fun `with firm service_catalogue off the ready-made services and the wider units are not there`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        get("service-catalogue", partner).status shouldBe 404
        get("service-catalogue/payroll", partner).status shouldBe 404
        get("clients/${client.id}/service-suggestions", partner).status shouldBe 404
        create("services/seed", partner, mapOf("keys" to listOf("payroll"))).status shouldBe 404
        service(partner, "payroll").status shouldBe 201
        val line = mapOf("serviceKey" to "payroll", "from" to "2026-02-01", "fee" to fee("12.00"), "feeUnit" to "per_employee")
        create("proposals", partner, mapOf("clientId" to client.id, "title" to "Offer", "lines" to listOf(line)))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "not_available"
    }
}
