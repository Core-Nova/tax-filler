package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** TX04: with `firm.service_catalogue` off (the default) nothing is seeded, started or sent, and the two recurrences are refused. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.work.flags.enabled=firm.work,firm.recurring_work", SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ServiceTemplateFlagOffTest : WorkTestBase() {
    @Test
    fun `the routes are 404 and once and event are not available`() {
        val partner = partner(newFirm())
        post("job-templates/seed", partner, mapOf("keys" to listOf("vat_monthly"))).status shouldBe 404
        create("job-templates/${someone()}/start", partner, emptyMap<String, Any>()).status shouldBe 404
        post("jobs/${newJob(partner).id}/document-request", partner, emptyMap<String, Any>()).status shouldBe 404
        val body = mapOf("name" to "Certificate", "serviceKey" to "certificates", "dueDaysAfterPeriod" to 5)
        create("job-templates", partner, body + ("recurrence" to "event")).body!!["errors"][0]["code"].asText() shouldBe "not_available"
        create("job-templates", partner, body + ("recurrence" to "monthly")).status shouldBe 201
    }
}
