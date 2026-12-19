package bg.taxfiller.practice

import bg.taxfiller.practice.service.AuthoritySweepService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate

/** AF33: with `firm.authorities` off (the default) the view answers 404 and the sweep sends nothing; the register still works. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class AuthoritiesFlagOffTest : PracticeTestBase() {
    @Autowired lateinit var sweep: AuthoritySweepService

    @Test
    fun `the view is 404 and the sweep skips the firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to lead.sub)).status shouldBe 201
        val poa =
            create(
                "poas",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to entity.id,
                    "scope" to "tax_authority",
                    // test-quality: allow-clock the service checks these dates against the real day
                    "expiresOn" to LocalDate.now().plusDays(3).toString(),
                ),
            )
        poa.status shouldBe 201
        var current = poa
        for (to in listOf("signing", "signed", "active")) current = move("poas/${poa.id}", partner, current.ifMatch(), to)
        get("entities/${entity.id}/filing-authority", partner).status shouldBe 404
        sweep.runOn(LocalDate.now()) // test-quality: allow-clock the service checks these dates against the real day
        jdbc
            .sql("select count(*) from outbox_event where subject = 'notify.requested' and payload -> 'refs' ->> 'poaId' = ?")
            .param(poa.id)
            .query(Int::class.java)
            .single() shouldBe 0
    }
}
