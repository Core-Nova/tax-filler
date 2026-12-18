package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.insights.mapper.ReportCsvWriter
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.FirmInvoiceEvent
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.get
import java.math.BigDecimal
import java.time.Instant
import java.util.UUID

/**
 * AF36: hours logged against billed, revenue per client and profitability (WIP and revenue per hour) from the events,
 * with amounts from billing-service, and the CSV export of any report.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, REPORTS_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class FirmFinanceReportsTest : InsightsTestBase() {
    private fun report(
        who: Member,
        name: String,
        query: String = "?from=$today&to=$today",
    ) = read("reports/$name$query", who)

    private fun rows(answer: Answer) = answer.body!!["rows"].toList()

    private fun issue(
        firm: String,
        client: String,
        amount: String,
        currency: Currency,
        subject: String = BillingEvents.FIRM_INVOICE_ISSUED,
    ): String {
        val id = someone()
        val event =
            FirmInvoiceEvent(UUID.randomUUID(), Instant.now(), UUID.fromString(firm), null, UUID.fromString(id), UUID.fromString(client))
        deliver(subject, event)
        billing.amounts[UUID.fromString(id)] = Money(BigDecimal(amount), currency)
        return id
    }

    /** Client [client]: 3 h billable on an invoiced job, 2 h billable on an open one, 1 h not billable. */
    private fun worked(
        firm: String,
        who: Member,
        client: String,
    ) {
        val invoiced = someone()
        val open = someone()
        job(firm, JobSpec(client, "invoiced", who.sub, jobId = invoiced))
        job(firm, JobSpec(client, "in_progress", who.sub, jobId = open))
        timeLogged(firm, EntrySpec(who.sub, today, 180, invoiced, client))
        timeLogged(firm, EntrySpec(who.sub, today, 120, open, client))
        timeLogged(firm, EntrySpec(who.sub, today, 60, open, client, billable = false))
    }

    @Test
    fun `hours logged, billable and billed per client, the unbilled rest is work in progress`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        worked(firm, partner, client)
        val answer = report(partner, "hours-billed")
        answer.status shouldBe 200
        val row = rows(answer).single()
        row["clientId"].asText() shouldBe client
        row["loggedHours"].asText() shouldBe "6.00"
        row["billableHours"].asText() shouldBe "5.00"
        row["billedHours"].asText() shouldBe "3.00"
        answer.body!!["totals"]["billedHours"].asText() shouldBe "3.00"
        rows(report(partner(newFirm()), "hours-billed")).shouldBeEmpty()
    }

    @Test
    fun `a time entry that was deleted or changed counts once, and a replayed event changes nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val entry = timeLogged(firm, EntrySpec(partner.sub, today, 60, null, client))
        timeLogged(firm, EntrySpec(partner.sub, today, 120, null, client, entryId = entry))
        rows(report(partner, "hours-billed")).single()["loggedHours"].asText() shouldBe "2.00"
        timeLogged(firm, EntrySpec(partner.sub, today, 120, null, client, entryId = entry, deleted = true))
        rows(report(partner, "hours-billed")).shouldBeEmpty()
    }

    @Test
    fun `a member without firm management sees only their own time and cannot ask for a colleague's`() {
        val firm = newFirm()
        val me = accountant(firm)
        val colleague = accountant(firm)
        val client = someone()
        timeLogged(firm, EntrySpec(me.sub, today, 60, null, client))
        timeLogged(firm, EntrySpec(colleague.sub, today, 240, null, client))
        rows(report(me, "hours-billed")).single()["loggedHours"].asText() shouldBe "1.00"
        report(me, "hours-billed", "?from=$today&to=$today&member=${colleague.sub}").code shouldBe "permission_missing"
        rows(report(partner(firm), "hours-billed")).single()["loggedHours"].asText() shouldBe "5.00"
    }

    @Test
    fun `revenue per client keeps currencies apart and leaves out credited invoices and hidden clients`() {
        val firm = newFirm()
        val partner = partner(firm)
        val outsider = accountant(firm)
        val leva = someone()
        val euro = someone()
        issue(firm, leva, "100.00", Currency.BGN)
        issue(firm, euro, "50.50", Currency.EUR)
        issue(firm, euro, "20.00", Currency.EUR)
        val credited = issue(firm, euro, "30.00", Currency.EUR)
        deliver(
            BillingEvents.FIRM_INVOICE_CREDITED,
            FirmInvoiceEvent(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(credited),
                UUID.fromString(euro),
            ),
        )
        val answer = report(partner, "revenue-by-client")
        answer.status shouldBe 200
        val byClient = rows(answer).associateBy { it["clientId"].asText() }
        byClient[leva]!!["issued"]["amount"].asText() shouldBe "100.00"
        byClient[leva]!!["issued"]["currency"].asText() shouldBe "BGN"
        byClient[euro]!!["invoicesIssued"].asInt() shouldBe 2
        byClient[euro]!!["issued"]["amount"].asText() shouldBe "70.50"
        answer.body!!["totals"]["amount.BGN"].asText() shouldBe "100.00"
        answer.body!!["totals"]["amount.EUR"].asText() shouldBe "70.50"
        restrict(firm, euro, partner.sub)
        rows(report(outsider, "revenue-by-client")).map { it["clientId"].asText() } shouldBe listOf(leva)
        rows(report(partner(newFirm()), "revenue-by-client")).shouldBeEmpty()
    }

    @Test
    fun `profitability gives the unbilled hours and the revenue per billable hour, and survives billing being down`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        worked(firm, partner, client)
        issue(firm, client, "100.00", Currency.EUR)
        val row = rows(report(partner, "profitability")).single()
        row["billableHours"].asText() shouldBe "5.00"
        row["billedHours"].asText() shouldBe "3.00"
        row["unbilledHours"].asText() shouldBe "2.00"
        row["issued"]["amount"].asText() shouldBe "100.00"
        row["ratePerHour"]["amount"].asText() shouldBe "20.00"
        row["ratePerHour"]["currency"].asText() shouldBe "EUR"

        billing.down = true
        try {
            val down = report(partner, "profitability")
            down.status shouldBe 200
            down.body!!["partial"][0].asText() shouldBe "amounts"
            val kept = rows(down).single()
            kept["unbilledHours"].asText() shouldBe "2.00"
            kept.has("issued") shouldBe false
        } finally {
            billing.down = false
        }
    }

    private fun csv(
        who: Member,
        path: String,
    ): Pair<Int, ByteArray> {
        val response = mvc.get("/v1/$path") { header("Authorization", "Bearer ${who.token}") }.andReturn()
        if (response.request.isAsyncStarted) {
            mvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                    .asyncDispatch(response),
            )
        }
        return response.response.status to response.response.contentAsByteArray
    }

    @Test
    fun `the CSV export is UTF-8 with a byte order mark, one currency per row and only plain decimals`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        issue(firm, client, "1234.50", Currency.EUR)
        val (status, bytes) = csv(partner, "reports/revenue-by-client/export?from=$today&to=$today")
        status shouldBe 200
        (bytes.take(3).map { it.toInt() and 0xff }) shouldBe listOf(0xEF, 0xBB, 0xBF)
        val text = String(bytes, Charsets.UTF_8).removePrefix(ReportCsvWriter.BOM)
        val lines = text.split("\r\n").filter { it.isNotEmpty() }
        lines[0] shouldBe "clientId;currency;invoicesIssued;issued;issuedCurrency;invoicesPaid;paid;paidCurrency"
        lines[1] shouldBe "$client;EUR;1;1234.50;EUR;0;0.00;EUR"

        val (_, comma) = csv(partner, "reports/revenue-by-client/export?from=$today&to=$today&delimiter=comma")
        String(comma, Charsets.UTF_8).removePrefix(ReportCsvWriter.BOM) shouldStartWith "clientId,currency,invoicesIssued"
        val (_, decimal) = csv(partner, "reports/revenue-by-client/export?from=$today&to=$today&decimal=comma")
        String(decimal, Charsets.UTF_8) shouldContain "1234,50"
    }

    @Test
    fun `the export checks what the report checks and is firm-scoped`() {
        val firm = newFirm()
        val partner = partner(firm)
        issue(firm, someone(), "10.00", Currency.EUR)
        csv(partner, "reports/revenue-by-client/export?delimiter=tab").first shouldBe 400
        csv(partner, "reports/revenue-by-client/export?delimiter=comma&decimal=comma").first shouldBe 400
        csv(partner, "reports/revenue-by-client/export?from=2026-02-01&to=2026-01-01").first shouldBe 400
        csv(partner, "reports/nothing/export").first shouldBe 404
        val other = String(csv(partner(newFirm()), "reports/revenue-by-client/export").second, Charsets.UTF_8)
        other shouldBe ReportCsvWriter.BOM
    }
}
