package bg.taxfiller.billing

import bg.taxfiller.billing.event.StatementEventsListener
import bg.taxfiller.billing.model.StatementLine
import bg.taxfiller.billing.model.StatementMatching
import bg.taxfiller.messaging.Event
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/**
 * AF41c: the firm's own statements arrive by event (once), a partner asks for proposals (read from the fake
 * document-service once), confirms them as payments through the payment path (once) or rejects them. Synthetic data
 * only: random ids, made-up names and references, invoices of 120.00 EUR (one line of 100.00 at 20 %).
 */
class StatementMatchTest : BillingTestBase() {
    @Autowired lateinit var listener: StatementEventsListener

    @Autowired lateinit var statements: FakeStatements

    @Autowired lateinit var names: FakeClientNames

    /** A booking day in the past (a payment is never dated in the future). */
    private val bookingDay: LocalDate = LocalDate.of(2026, 11, 20)

    private fun imported(
        firm: String,
        clientId: String,
        documentId: String = someone(),
        eventId: String = someone(),
    ): String {
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to eventId,
                "occurredAt" to "2026-11-21T08:00:00Z",
                "firmId" to firm,
                "actorId" to someone(),
                "documentId" to documentId,
                "clientId" to clientId,
                "format" to "camt.053",
                "statementCount" to 1,
                "transactionCount" to 3,
                "aFieldFromLater" to "ignored",
            )
        listener.onStatementImported(Event(StatementMatching.SUBJECT, json.writeValueAsBytes(payload), eventId, 1))
        return documentId
    }

    /** A firm whose own statements are filed under a client group of its own, and its partner. */
    private fun ownFirm(): Triple<String, Member, String> {
        val firm = newFirm()
        val partner = partner(firm)
        val own = someone()
        put("statement-matching/settings", partner, mapOf("ownClientId" to own)).status shouldBe 200
        return Triple(firm, partner, own)
    }

    private fun line(
        entry: Int,
        amount: String,
        reference: String? = null,
        counterparty: String? = null,
    ) = StatementLine(1, entry, BigDecimal(amount), "EUR", bookingDay, reference, counterparty)

    private fun numberOf(invoice: Answer): String = invoice.body!!["data"]["number"].asText()

    private fun imports(
        who: Member,
        status: String? = null,
    ): List<String> =
        get("statement-imports" + (status?.let { "?status=$it" } ?: ""), who).body!!["items"].map { it["documentId"].asText() }

    @Test
    fun `an imported statement of the firm's own client group is taken once, others are left alone`() {
        val (firm, partner, own) = ownFirm()
        val eventId = someone()
        val document = imported(firm, own, eventId = eventId)
        imported(firm, own, document, eventId)
        imported(firm, own, document)
        imported(firm, someone())
        imports(partner) shouldContainExactlyInAnyOrder listOf(document)
        imports(partner, "pending") shouldContainExactlyInAnyOrder listOf(document)
        imports(partner, "proposed").size shouldBe 0
        imports(partner(newFirm())).size shouldBe 0
        get("statement-imports?status=other", partner).status shouldBe 400
    }

    @Test
    fun `a firm that named no client group takes no statement`() {
        val firm = newFirm()
        val partner = partner(firm)
        get("statement-matching/settings", partner).body!!["ownClientId"].isNull shouldBe true
        imported(firm, someone())
        imports(partner).size shouldBe 0
        put("statement-matching/settings", accountant(firm), mapOf("ownClientId" to someone())).status shouldBe 403
    }

    @Test
    fun `proposals are made once and a confirmed match records the payment once`() {
        val (firm, partner, own) = ownFirm()
        val client = someone()
        val invoice = issue(newInvoice(partner, client), partner)
        val document = imported(firm, own)
        statements.files[UUID.fromString(document)] =
            listOf(line(1, "-30.00", "rent"), line(2, "120.00", "Invoice ${numberOf(invoice)}"), line(3, "7.00", "interest"))
        val first = post("statement-imports/$document/proposals", partner, emptyMap<String, Any>())
        first.status shouldBe 200
        val match = first.body!!["items"].single()
        match["status"].asText() shouldBe "proposed"
        match["basis"].asText() shouldBe "number"
        match["invoiceId"].asText() shouldBe invoice.id
        match["entry"].asInt() shouldBe 2
        match["amount"]["amount"].asText() shouldBe "120.00"
        val reads = statements.reads.get()
        post("statement-imports/$document/proposals", partner, emptyMap<String, Any>()).body!!["items"].size() shouldBe 1
        statements.reads.get() shouldBe reads
        imports(partner, "proposed") shouldContainExactlyInAnyOrder listOf(document)

        val confirmed = post("statement-matches/${match["id"].asText()}/confirm", partner, emptyMap<String, Any>())
        confirmed.status shouldBe 200
        confirmed.body!!["status"].asText() shouldBe "confirmed"
        confirmed.body!!["decidedBy"].asText() shouldBe partner.sub
        post("statement-matches/${match["id"].asText()}/confirm", partner, emptyMap<String, Any>()).status shouldBe 200
        val paid = get("invoices/${invoice.id}", partner).body!!
        paid["status"]["key"].asText() shouldBe "paid"
        paid["data"]["paidOn"].asText() shouldBe bookingDay.toString()
        val payments = get("payments?invoice=${invoice.id}", partner).body!!["items"]
        payments.size() shouldBe 1
        payments[0]["method"].asText() shouldBe "bank_transfer"
        post("statement-matches/${match["id"].asText()}/reject", partner, emptyMap<String, Any>()).status shouldBe 409

        listOf("statement_matching_settings", "consumed_event", "statement_import", "statement_match").forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
    }

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `an ambiguous match is confirmed only for one of its candidates`() {
        val (firm, partner, own) = ownFirm()
        val client = someone()
        names.names[UUID.fromString(client)] = "Example Partners"
        val first = issue(newInvoice(partner, client), partner)
        val second = issue(newInvoice(partner, client), partner)
        val document = imported(firm, own)
        statements.files[UUID.fromString(document)] = listOf(line(1, "120.00", counterparty = "EXAMPLE PARTNERS"))
        val match = post("statement-imports/$document/proposals", partner, emptyMap<String, Any>()).body!!["items"].single()
        match["status"].asText() shouldBe "ambiguous"
        match["basis"].asText() shouldBe "client_name"
        match["invoiceId"].isNull shouldBe true
        match["candidates"].map { it.asText() } shouldContainExactlyInAnyOrder listOf(first.id, second.id)
        val id = match["id"].asText()
        val none = post("statement-matches/$id/confirm", partner, emptyMap<String, Any>())
        none.status shouldBe 400
        none.body!!["errors"][0]["code"].asText() shouldBe "required"
        val other = post("statement-matches/$id/confirm", partner, mapOf("invoiceId" to someone()))
        other.body!!["errors"][0]["code"].asText() shouldBe "not_candidate"
        val confirmed = post("statement-matches/$id/confirm", partner, mapOf("invoiceId" to second.id))
        confirmed.body!!["invoiceId"].asText() shouldBe second.id
        get("invoices/${second.id}", partner).body!!["status"]["key"].asText() shouldBe "paid"
        get("invoices/${first.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
    }

    @Test
    fun `a rejected match records nothing and cannot be confirmed`() {
        val (firm, partner, own) = ownFirm()
        val invoice = issue(newInvoice(partner), partner)
        val document = imported(firm, own)
        statements.files[UUID.fromString(document)] = listOf(line(1, "120.00", numberOf(invoice)))
        val id = post("statement-imports/$document/proposals", partner, emptyMap<String, Any>()).body!!["items"][0]["id"].asText()
        post("statement-matches/$id/reject", partner, emptyMap<String, Any>()).body!!["status"].asText() shouldBe "rejected"
        post("statement-matches/$id/reject", partner, emptyMap<String, Any>()).status shouldBe 200
        post("statement-matches/$id/confirm", partner, emptyMap<String, Any>()).status shouldBe 409
        get("statement-matches?document=$document&status=rejected", partner).body!!["items"].size() shouldBe 1
        get("statement-matches?document=$document&status=confirmed", partner).body!!["items"].size() shouldBe 0
        get("invoices/${invoice.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
    }

    @Test
    fun `an invoice paid meanwhile refuses the confirmation and the match stays proposed`() {
        val (firm, partner, own) = ownFirm()
        val invoice = issue(newInvoice(partner), partner)
        val document = imported(firm, own)
        statements.files[UUID.fromString(document)] = listOf(line(1, "120.00", numberOf(invoice)))
        val id = post("statement-imports/$document/proposals", partner, emptyMap<String, Any>()).body!!["items"][0]["id"].asText()
        pay(get("invoices/${invoice.id}", partner), partner, "120.00").status shouldBe 201
        post("statement-matches/$id/confirm", partner, emptyMap<String, Any>()).status shouldBe 409
        get("statement-matches?document=$document", partner).body!!["items"][0]["status"].asText() shouldBe "proposed"
        get("payments?invoice=${invoice.id}", partner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `who may do what, unknown and unreadable statements, other firms and restricted clients`() {
        val (firm, partner, own) = ownFirm()
        val accountant = accountant(firm)
        val client = someone()
        val invoice = issue(newInvoice(partner, client), partner)
        val unreadable = imported(firm, own)
        post("statement-imports/$unreadable/proposals", partner, emptyMap<String, Any>()).status shouldBe 404
        post("statement-imports/${someone()}/proposals", partner, emptyMap<String, Any>()).status shouldBe 404
        val document = imported(firm, own)
        statements.files[UUID.fromString(document)] = listOf(line(1, "120.00", numberOf(invoice)))
        post("statement-imports/$document/proposals", accountant, emptyMap<String, Any>()).status shouldBe 403
        val id = post("statement-imports/$document/proposals", partner, emptyMap<String, Any>()).body!!["items"][0]["id"].asText()
        get("statement-matches?document=$document", accountant).body!!["items"].size() shouldBe 1
        get("statement-matches", accountant).status shouldBe 400
        post("statement-matches/$id/confirm", accountant, emptyMap<String, Any>()).status shouldBe 403

        val stranger = partner(newFirm())
        get("statement-matches?document=$document", stranger).body!!["items"].size() shouldBe 0
        post("statement-matches/$id/confirm", stranger, emptyMap<String, Any>()).status shouldBe 404

        restrict(firm, client)
        get("statement-matches?document=$document", accountant).body!!["items"].size() shouldBe 0
        get("statement-matches?document=$document", partner).body!!["items"].size() shouldBe 1
    }
}
