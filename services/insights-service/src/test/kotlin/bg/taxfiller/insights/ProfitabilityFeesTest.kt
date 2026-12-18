package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.model.TimeValueLine
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.FirmInvoiceEvent
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/**
 * AF24: the profitability report with the value of time from work-service: billable and billed value, work in progress in
 * fees, cost and margin (for `firm.manage` only), per currency, and what it does when work-service is off or down.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, REPORTS_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ProfitabilityFeesTest : InsightsTestBase() {
    @Autowired lateinit var timeValues: FakeTimeValues

    private fun profitability(who: Member) = read("reports/profitability?from=$today&to=$today", who)

    private fun issue(
        firm: String,
        client: String,
        amount: String,
        currency: Currency,
    ) {
        val id = someone()
        val event =
            FirmInvoiceEvent(UUID.randomUUID(), Instant.now(), UUID.fromString(firm), null, UUID.fromString(id), UUID.fromString(client))
        deliver(BillingEvents.FIRM_INVOICE_ISSUED, event)
        billing.amounts[UUID.fromString(id)] = Money(BigDecimal(amount), currency)
    }

    private fun line(
        client: String,
        currency: Currency = Currency.EUR,
        cost: String? = "40.00",
    ) = TimeValueLine(
        UUID.fromString(client),
        currency,
        300,
        180,
        30,
        BigDecimal("500.00"),
        BigDecimal("300.00"),
        BigDecimal("200.00"),
        cost?.let { BigDecimal(it) },
        cost?.let { 270L },
    )

    private fun logged(
        firm: String,
        who: Member,
        client: String,
    ) {
        val job = someone()
        job(firm, JobSpec(client, "invoiced", who.sub, jobId = job))
        timeLogged(firm, EntrySpec(who.sub, today, 180, job, client))
    }

    @Test
    fun `a row holds the fee values, the work in progress in fees, cost and both margins for a partner`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        logged(firm, partner, client)
        issue(firm, client, "450.00", Currency.EUR)
        timeValues.lines[partner.token] = listOf(line(client))

        val answer = profitability(partner)
        val row = answer.body!!["rows"].single()
        row["billableValue"]["amount"].asText() shouldBe "500.00"
        row["billedValue"]["amount"].asText() shouldBe "300.00"
        row["wipFees"]["amount"].asText() shouldBe "200.00"
        row["wipFees"]["currency"].asText() shouldBe "EUR"
        row["unratedHours"].asText() shouldBe "0.50"
        row["cost"]["amount"].asText() shouldBe "40.00"
        row["margin"]["amount"].asText() shouldBe "460.00"
        row["realisedMargin"]["amount"].asText() shouldBe "410.00"
        row["issued"]["amount"].asText() shouldBe "450.00"
        answer.body!!["totals"]["fees.wip.EUR"].asText() shouldBe "200.00"
        answer.body!!["totals"]["fees.margin.EUR"].asText() shouldBe "460.00"
        (answer.body!!["partial"]?.size() ?: 0) shouldBe 0
        timeValues.lastToken shouldBe partner.token
        timeValues.lastRange shouldBe (today to today)
    }

    @Test
    fun `a member without the cost sees the values with no cost and no margin`() {
        val firm = newFirm()
        val partner = partner(firm)
        val reader = accountant(firm)
        val client = someone()
        logged(firm, partner, client)
        timeValues.lines[reader.token] = listOf(line(client, cost = null))
        val row = profitability(reader).body!!["rows"].single()
        row["wipFees"]["amount"].asText() shouldBe "200.00"
        row.has("cost") shouldBe false
        row.has("margin") shouldBe false
        row.has("realisedMargin") shouldBe false
    }

    @Test
    fun `a currency with time and no revenue gets its own row and money is never mixed`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        logged(firm, partner, client)
        issue(firm, client, "100.00", Currency.EUR)
        timeValues.lines[partner.token] = listOf(line(client, Currency.BGN), line(client, Currency.EUR))
        val rows = profitability(partner).body!!["rows"].toList()
        rows.map { it["wipFees"]["currency"].asText() } shouldBe listOf("BGN", "EUR")
        rows[0].has("issued") shouldBe false
        rows[1]["issued"]["currency"].asText() shouldBe "EUR"
        rows[0]["billableHours"].asText() shouldBe rows[1]["billableHours"].asText()
    }

    @Test
    fun `values of another firm are not this firm's, and a firm with time tracking off has the report as before`() {
        val firm = newFirm()
        val partner = partner(firm)
        val stranger = partner(newFirm())
        val client = someone()
        logged(firm, partner, client)
        timeValues.lines[stranger.token] = listOf(line(someone()))
        val own = profitability(partner).body!!["rows"].single()
        own.has("wipFees") shouldBe false
        own.has("billableValue") shouldBe false
        profitability(stranger).body!!["rows"].toList().none { it["clientId"].asText() == client } shouldBe true

        timeValues.lines[partner.token] = listOf(line(client))
        timeValues.off = true
        try {
            val off = profitability(partner)
            off.body!!["rows"].single().has("wipFees") shouldBe false
            (off.body!!["partial"]?.size() ?: 0) shouldBe 0
        } finally {
            timeValues.off = false
        }
    }

    @Test
    fun `work-service being down keeps the hours and the revenue and marks the values partial`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        logged(firm, partner, client)
        issue(firm, client, "100.00", Currency.EUR)
        timeValues.lines[partner.token] = listOf(line(client))
        timeValues.down = true
        try {
            val down = profitability(partner)
            down.status shouldBe 200
            down.body!!["partial"].map { it.asText() } shouldBe listOf("values")
            val row = down.body!!["rows"].single()
            row["unbilledHours"].asText() shouldBe "0.00"
            row["issued"]["amount"].asText() shouldBe "100.00"
            row.has("wipFees") shouldBe false
        } finally {
            timeValues.down = false
        }
    }
}
