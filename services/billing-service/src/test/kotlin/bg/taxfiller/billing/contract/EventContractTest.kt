package bg.taxfiller.billing.contract

import bg.taxfiller.billing.event.InvoiceEventSubjects
import bg.taxfiller.billing.event.InvoiceFacts
import bg.taxfiller.billing.event.InvoiceSearchFacts
import bg.taxfiller.billing.event.NotifyCommand
import bg.taxfiller.billing.event.OutboxBillingEventRecorder
import bg.taxfiller.billing.event.OutboxPlanEventRecorder
import bg.taxfiller.billing.event.PlanEventSubjects
import bg.taxfiller.billing.model.CoveredReturn
import bg.taxfiller.billing.model.EarlyStart
import bg.taxfiller.billing.model.PlanEnding
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.billing.model.PlanTexts
import bg.taxfiller.billing.model.PlanType
import bg.taxfiller.billing.model.PlanWithdrawal
import bg.taxfiller.billing.model.TraderDetails
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.SearchEvents
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event billing-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxBillingEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()
    private val invoice = InvoiceFacts(firm, id(), id())

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the firm invoice events match the catalogue`() {
        recorder.invoice(BillingEvents.FIRM_INVOICE_ISSUED, actor, invoice.copy(jobIds = listOf(id()), dueDate = LocalDate.of(2027, 2, 10)))
        recorder.invoice(BillingEvents.FIRM_INVOICE_ISSUED, null, invoice)
        recorder.invoice(BillingEvents.FIRM_INVOICE_PAID, actor, invoice)
        recorder.invoice(InvoiceEventSubjects.PARTLY_PAID, null, invoice)
        recorder.invoice(BillingEvents.FIRM_INVOICE_OVERDUE, null, invoice.copy(days = 14, pauseWork = true))
        recorder.invoice(BillingEvents.FIRM_INVOICE_CREDITED, actor, invoice.copy(creditNoteId = id()))
        assertAllValid(
            BillingEvents.FIRM_INVOICE_ISSUED,
            BillingEvents.FIRM_INVOICE_PAID,
            InvoiceEventSubjects.PARTLY_PAID,
            BillingEvents.FIRM_INVOICE_OVERDUE,
            BillingEvents.FIRM_INVOICE_CREDITED,
        )
    }

    @Test
    fun `the search feed and the notify command match the catalogue`() {
        val doc = InvoiceSearchFacts(firm, id(), id(), "issued", "2027-0000000001")
        recorder.searchDocUpserted(actor, doc)
        recorder.searchDocRemoved(null, doc)
        recorder.notifyRequested(
            actor,
            NotifyCommand(firm, "billing.invoice.overdue", listOf(id().toString()), mapOf("invoiceId" to id().toString()), "contact"),
        )
        json.readTree(sent.single { it.first == "notify.requested" }.second)["recipientAudience"].asText() shouldBe "contact"
        assertAllValid(SearchEvents.DOC_UPSERTED, SearchEvents.DOC_REMOVED, "notify.requested")
    }

    @Test
    fun `the paid plan events match the catalogue`() {
        val plans = OutboxPlanEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))
        val bought =
            PlanPurchase(
                id(),
                id(),
                "test-plan",
                BigDecimal("30.00"),
                300,
                "EUR",
                PlanPurchase.ACTIVE,
                now,
                now.plusSeconds(1_209_600),
                now.plusSeconds(1_209_600),
                null,
                actor,
            )
        plans.purchased(bought)
        plans.purchased(bought.copy(earlyStart = EarlyStart("2026-12", now, "2026-12", now), serviceStartsAt = now))
        plans.withdrawn(
            bought.copy(status = PlanPurchase.WITHDRAWN, withdrawal = PlanWithdrawal("2026-12", now, actor, BigDecimal("30.00"))),
        )
        plans.withdrawn(
            bought.copy(
                status = PlanPurchase.WITHDRAWN,
                withdrawal = PlanWithdrawal("2027-01", now, actor, BigDecimal("30.00"), consumerName = "Проба Примерна"),
            ),
        )
        val texts = PlanTexts("Example plan", listOf("Example service"), "Final price with VAT.", "Does not renew.", "Example terms.")
        val offer =
            PlanOffer("test-plan", bought.price, "EUR", 300, "2026-12", PlanType.ONE_RETURN, mapOf("bg" to texts, "en" to texts))
        val trader = TraderDetails("Example Trader Ltd", "1 Example Street", "000000000", "plans@example.test", "+359 2 000 0000")
        plans.purchased(bought.copy(type = PlanType.ONE_RETURN, coveredReturn = CoveredReturn(2026, "BG")), offer, trader)
        plans.ended(bought.copy(status = PlanPurchase.ENDED, ending = PlanEnding(now, actor, BigDecimal("30.00"))))
        plans.erasureCompleted(id(), now)
        val told = sent.last { it.first == PlanEventSubjects.PURCHASED }.second
        told shouldNotContain "30.00"
        json.readTree(told)["texts"]["bg"].has("terms") shouldBe false
        assertAllValid(PlanEventSubjects.PURCHASED, PlanEventSubjects.WITHDRAWN, PlanEventSubjects.ENDED, "user.erasure_completed")
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("billing.firm_invoice.paid.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("billing.nothing", "{}").single() shouldBe "billing.nothing is not a channel of the catalogue"
    }
}
