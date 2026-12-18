package bg.taxfiller.practice

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** `firm.practice` on and `firm.crm` at its default (off): leads and related people answer 404, the rest works and pinned facts have no limit. */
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
}
