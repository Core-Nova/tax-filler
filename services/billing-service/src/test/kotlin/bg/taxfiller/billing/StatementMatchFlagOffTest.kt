package bg.taxfiller.billing

import bg.taxfiller.billing.event.StatementEventsListener
import bg.taxfiller.billing.model.StatementMatching
import bg.taxfiller.messaging.Event
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** `firm.billing` on, `billing.statement_matching` at its registry default (off): no route, and the event is not taken. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, WEBHOOK_SECRET_ON, BILLING_ONLY])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class StatementMatchFlagOffTest : BillingTestBase() {
    @Autowired lateinit var listener: StatementEventsListener

    @Test
    fun `with the flag off the routes answer 404 and an imported statement is not recorded`() {
        val firm = newFirm()
        val partner = partner(firm)
        get("statement-matching/settings", partner).status shouldBe 404
        put("statement-matching/settings", partner, mapOf("ownClientId" to someone())).status shouldBe 404
        get("statement-imports", partner).status shouldBe 404
        post("statement-imports/${someone()}/proposals", partner, emptyMap<String, Any>()).status shouldBe 404
        get("statement-matches?document=${someone()}", partner).status shouldBe 404
        post("statement-matches/${someone()}/confirm", partner, emptyMap<String, Any>()).status shouldBe 404
        post("statement-matches/${someone()}/reject", partner, emptyMap<String, Any>()).status shouldBe 404

        val eventId = someone()
        val payload =
            mapOf(
                "eventId" to eventId,
                "occurredAt" to "2026-11-21T08:00:00Z",
                "firmId" to firm,
                "documentId" to someone(),
                "clientId" to someone(),
                "format" to "mt940",
                "statementCount" to 1,
                "transactionCount" to 0,
            )
        listener.onStatementImported(Event(StatementMatching.SUBJECT, json.writeValueAsBytes(payload), eventId, 1))
        inFirm(firm) { jdbc.sql("select count(*) from consumed_event").query(Int::class.java).single() } shouldBe 0
        inFirm(firm) { jdbc.sql("select count(*) from statement_import").query(Int::class.java).single() } shouldBe 0
    }
}
