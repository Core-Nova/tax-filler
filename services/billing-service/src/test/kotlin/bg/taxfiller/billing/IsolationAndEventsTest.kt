package bg.taxfiller.billing

import bg.taxfiller.billing.config.TemplateTransactionRunner
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's and practice's events, portal contacts and the outbox relay. */
class IsolationAndEventsTest : BillingTestBase() {
    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        newExtraWork(partner)
        val client = someone()
        val paid = issue(newInvoice(partner, client), partner)
        pay(paid, partner, "10.00").status shouldBe 201
        val payer = contact(firm, client, listOf("pay"))
        val online = issue(newInvoice(partner, client), partner)
        val link = post("portal/invoices/${online.id}/checkout", payer, emptyMap<String, Any>())
        val checkoutId = link.body!!["checkoutUrl"].asText().substringAfterLast('/')
        webhook(succeeded(checkoutId, "120.00")).status shouldBe 204
        put("settings", partner, mapOf("pauseOnOverdue" to true)).status shouldBe 200
        restrict(firm, someone(), partner.sub)
        joined(accountant(firm))
        val tables =
            listOf(
                "invoice",
                "invoice_number_series",
                "extra_work",
                "record_activity",
                "idempotency_key",
                "client_access",
                "member_status",
                "portal_access",
                "payment",
                "checkout_session",
                "provider_event",
                "billing_settings",
            )
        tables.forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update invoice set data = data").update() } shouldBe 0
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val invoice = newInvoice(partner(firm))
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(accountant.sub),
                null,
            )
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        get("invoices/${invoice.id}", accountant).code shouldBe "member_inactive"
        get("extra-work", accountant).code shouldBe "member_inactive"
        joined(accountant)
        get("invoices/${invoice.id}", accountant).status shouldBe 200
    }

    @Test
    fun `a portal contact has no firm invoice routes, only the portal's`() {
        val firm = newFirm()
        val client = someone()
        val invoice = newInvoice(partner(firm), client)
        val portal = contact(firm, client)
        get("invoices/${invoice.id}", portal).status shouldBe 403
        get("invoices", portal).status shouldBe 404
    }

    @Test
    fun `the relay publishes billing events and decision records with their ids, never a line text, and no amount but the issued total`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lines = listOf(mapOf("description" to "Скрит ред", "unitPrice" to "987.65"))
        val issued = issue(newInvoice(partner, lines = lines), partner)
        move("invoices/${issued.id}", partner, issued.ifMatch(), "credited", mapOf("reason" to "Скрита причина")).status shouldBe 200
        val sent = CopyOnWriteArrayList<Triple<String, String, String>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    sent += Triple(subject, messageId, String(data))
                }
            }
        val relay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(tx), Clock.systemUTC())
        while (relay.runOnce() > 0) {
            // drain every pending row, other tests' included
        }
        val mine = sent.filter { it.first.startsWith("billing.") && it.third.contains(issued.id) }
        mine.map { it.first }.toSet() shouldBe setOf(BillingEvents.FIRM_INVOICE_ISSUED, BillingEvents.FIRM_INVOICE_CREDITED)
        json.readTree(mine[0].third)["eventId"].asText() shouldBe mine[0].second
        sent.map { it.first } shouldContain AuditEvents.DECISION
        val total = issued.body!!["data"]["total"]
        val issuedEvent = json.readTree(mine.first { it.first == BillingEvents.FIRM_INVOICE_ISSUED }.third)
        issuedEvent["total"].asText() shouldBe total["amount"].asText()
        issuedEvent["currency"].asText() shouldBe total["currency"].asText()
        issuedEvent["dueDate"].asText() shouldBe issued.body!!["data"]["dueDate"].asText()
        sent.forEach { it.third shouldNotContain "Скрит" }
        mine.filter { it.first != BillingEvents.FIRM_INVOICE_ISSUED }.forEach { it.third shouldNotContain "987.65" }
    }
}
