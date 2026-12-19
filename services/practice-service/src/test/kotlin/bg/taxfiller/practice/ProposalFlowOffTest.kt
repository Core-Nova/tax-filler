package bg.taxfiller.practice

import bg.taxfiller.practice.service.ProposalSweepService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate
import java.util.UUID

/** AF32: with `firm.proposals` off (the default) sending freezes nothing, the sweep leaves the firm alone. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ProposalFlowOffTest : PracticeTestBase() {
    @Autowired lateinit var sweep: ProposalSweepService

    @Test
    fun `nothing of the flow is on`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)
        service(partner, "vat_monthly")
        val draft =
            create(
                "proposals",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "recipientId" to signer.id,
                    "title" to "Example",
                    // test-quality: allow-clock the service checks these dates against the real day
                    "validUntil" to LocalDate.now().minusDays(5).toString(),
                    "lines" to listOf(mapOf("serviceKey" to "vat_monthly", "fee" to fee("10.00"))),
                ),
            )
        send(draft.id, partner, draft.ifMatch()).status shouldBe 200
        val sent = get("proposals/${draft.id}", partner)
        sent.body!!["data"].has("contentHash") shouldBe false
        sweep.runOn(LocalDate.now()) // test-quality: allow-clock the service checks these dates against the real day
        get("proposals/${draft.id}", partner).body!!["status"]["key"].asText() shouldBe "sent"
        inFirm(partner.firm) {
            jdbc
                .sql(
                    "select count(*) from proposal_reminder where proposal_id = ?",
                ).param(UUID.fromString(draft.id))
                .query(Int::class.java)
                .single()
        } shouldBe 0
    }
}
