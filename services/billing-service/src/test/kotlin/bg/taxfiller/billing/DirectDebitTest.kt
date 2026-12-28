package bg.taxfiller.billing

import bg.taxfiller.billing.model.AttemptStatus
import bg.taxfiller.billing.repository.AttemptChange
import bg.taxfiller.billing.repository.AttemptStore
import bg.taxfiller.billing.service.DirectDebitSweepService
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.CompletableFuture

/**
 * Direct debit (AF40): a mandate makes the sweep schedule a collection of each unpaid invoice of the client group,
 * pre-notified the firm's days ahead, collect it on the day and leave a failed one unpaid with its reason.
 */
class DirectDebitTest : SavedMethodTestBase() {
    @Autowired lateinit var sweep: DirectDebitSweepService

    @Autowired lateinit var store: AttemptStore

    private fun today(): LocalDate = LocalDate.now(ZoneId.of("Europe/Sofia"))

    /** An invoice of [clientId] issued by [who], due in [days] days. */
    private fun dueIn(
        who: Member,
        clientId: String,
        days: Long,
    ): Answer {
        val body =
            mapOf(
                "clientId" to clientId,
                "period" to "2026-11",
                "dueDate" to today().plusDays(days).toString(),
                "lines" to listOf(mapOf("description" to "Monthly bookkeeping", "unitPrice" to "100.00")),
            )
        return issue(create("invoices", who, body).also { it.status shouldBe 201 }, who)
    }

    private fun attempts(
        invoice: Answer,
        who: Member,
    ): List<JsonNode> = get("portal/invoices/${invoice.id}/attempts", who).body!!["items"].toList()

    /** The collection's day has come (the test moves it to today rather than waiting). */
    private fun dayHasCome(
        firm: String,
        attemptId: String,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update payment_attempt set collect_on = ? where id = cast(? as uuid)")
                .params(java.sql.Date.valueOf(today()), attemptId)
                .update()
        }
    }

    @Test
    fun `a mandate schedules a pre-notified collection, collects it on the day and a failure leaves the invoice open`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        put("settings", partner, mapOf("debitNoticeDays" to 3)).body!!["debitNoticeDays"].asInt() shouldBe 3
        activeMandate(payer, client)
        val soon = dueIn(partner, client, 1)
        val later = dueIn(partner, client, 10)
        val elsewhere = someone()
        val unrelated = dueIn(partner, elsewhere, 1)
        sweep.runOnce(500)
        sweep.runOnce(500)
        val first = attempts(soon, payer).single()
        listOf(first["kind"].asText(), first["status"].asText(), first["collectOn"].asText()) shouldContainExactly
            listOf("collection", "scheduled", today().plusDays(3).toString())
        attempts(later, payer).single()["collectOn"].asText() shouldBe today().plusDays(10).toString()
        attempts(unrelated, contact(firm, elsewhere)).size shouldBe 0
        get("invoices/${soon.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "debit_scheduled"
        outboxWhere(NotifyContract.REQUESTED, "eventKey", "billing.invoice.debit_notice")
            .single { it["refs"]["invoiceId"].asText() == soon.id }
            .let { notice ->
                notice["recipientIds"].map { it.asText() } shouldContainExactly listOf(payer.sub)
                notice["recipientAudience"].asText() shouldBe "contact"
            }
        dayHasCome(firm, first["id"].asText())
        sweep.runOnce(500)
        attempts(soon, payer).single()["status"].asText() shouldBe "pending"
        webhook(chargeNotice(first["id"].asText(), "charge.failed", "insufficient_funds")).status shouldBe 204
        get("invoices/${soon.id}", partner).body!!["status"]["key"].asText() shouldBe "issued"
        get("invoices/${soon.id}/history", partner).body!!["items"][0]["note"].asText() shouldBe "payment_failed:insufficient_funds"
        sweep.runOnce(500)
        attempts(soon, payer).map { it["status"].asText() } shouldContainExactly listOf("failed")
    }

    @Test
    fun `a due collection is taken by one replica only, and a settled attempt never moves again`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        activeMandate(payer, client)
        val invoice = dueIn(partner, client, 1)
        sweep.runOnce(500)
        val id = attempts(invoice, payer).single()["id"].asText()
        val move = { to: String, from: Set<String> ->
            inFirm(firm) { store.move(UUID.fromString(firm), UUID.fromString(id), AttemptChange(to, FIXED_INSTANT), from) }
        }
        // both replicas listed it as due before either took it
        (1..2)
            .map { CompletableFuture.supplyAsync { move(AttemptStatus.PENDING, AttemptStatus.WAITING) } }
            .map { it.join() } shouldContainExactlyInAnyOrder listOf(true, false)
        webhook(chargeNotice(id, "charge.succeeded")).status shouldBe 204
        move(AttemptStatus.FAILED, AttemptStatus.AWAITING_PROVIDER) shouldBe false
        attempts(invoice, payer).single()["status"].asText() shouldBe "succeeded"
    }

    @Test
    fun `a collection that succeeds pays the invoice by direct debit, for no more than was notified`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        activeMandate(payer, client)
        val invoice = dueIn(partner, client, 0)
        sweep.runOnce(500)
        val scheduled = attempts(invoice, payer).single()
        scheduled["collectOn"].asText() shouldBe today().plusDays(14).toString()
        pay(get("invoices/${invoice.id}", partner), partner, "20.00").status shouldBe 201
        dayHasCome(firm, scheduled["id"].asText())
        sweep.runOnce(500)
        val pending = attempts(invoice, payer).single()
        pending["amount"]["amount"].asText() shouldBe "100.00"
        webhook(chargeNotice(pending["id"].asText(), "charge.succeeded")).status shouldBe 204
        get("invoices/${invoice.id}", partner).body!!["status"]["key"].asText() shouldBe "paid"
        val payments = get("payments?invoice=${invoice.id}", partner).body!!["items"].map { it["method"].asText() }
        payments shouldContainExactly listOf("direct_debit", "bank_transfer")
    }

    @Test
    fun `removing or replacing the mandate cancels its scheduled collections, a revoked mandate is removed`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val payer = contact(firm, client, listOf("pay"))
        val mandate = activeMandate(payer, client)
        val invoice = dueIn(partner, client, 5)
        sweep.runOnce(500)
        delete("portal/payment-methods/$mandate", payer, null).status shouldBe 204
        val cancelled = attempts(invoice, payer).single()
        listOf(cancelled["status"].asText(), cancelled["failureReason"].asText()) shouldContainExactly listOf("cancelled", "method_removed")
        activeMandate(payer, client)
        sweep.runOnce(500)
        attempts(invoice, payer).map { it["status"].asText() } shouldContainExactly listOf("scheduled", "cancelled")
        val other = dueIn(partner, client, 0)
        sweep.runOnce(500)
        val collection = attempts(other, payer).single()
        dayHasCome(firm, collection["id"].asText())
        sweep.runOnce(500)
        webhook(chargeNotice(collection["id"].asText(), "charge.failed", "mandate_revoked")).status shouldBe 204
        get("portal/payment-methods", payer).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `the pre-notification days are a firm setting from 1 to 30, 14 by default`() {
        val firm = newFirm()
        val partner = partner(firm)
        get("settings", partner).body!!["debitNoticeDays"].asInt() shouldBe 14
        put("settings", partner, mapOf("debitNoticeDays" to 0)).code shouldBe "validation_failed"
        put("settings", partner, mapOf("debitNoticeDays" to 31)).code shouldBe "validation_failed"
        put("settings", partner, mapOf("debitNoticeDays" to 5)).body!!["debitNoticeDays"].asInt() shouldBe 5
        put("settings", partner, mapOf("overdueDays" to 2)).body!!["debitNoticeDays"].asInt() shouldBe 5
    }
}
