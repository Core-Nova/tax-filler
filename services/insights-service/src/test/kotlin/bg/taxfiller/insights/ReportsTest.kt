package bg.taxfiller.insights

import bg.taxfiller.common.Currency
import bg.taxfiller.common.Money
import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.DeadlineClosed
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** A firm invoice as billing's events name it (ids and the due date on the issued event only, never an amount). */
data class InvoiceSpec(
    val invoiceId: String,
    val clientId: String,
    val dueDate: LocalDate? = null,
)

/** `GET /v1/reports/{name}`: every report from the events, filtered by access, money per currency, and the refusals. */
class ReportsTest : InsightsTestBase() {
    private val monday: LocalDate get() = WeekCapacity.mondayOf(today)

    private fun invoice(
        firm: String,
        subject: String,
        spec: InvoiceSpec,
    ) {
        val event =
            FirmInvoiceEvent(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.fromString(spec.invoiceId),
                UUID.fromString(spec.clientId),
                dueDate = spec.dueDate,
            )
        deliver(subject, event)
    }

    /** What billing-service will answer for [invoiceId] when asked for its total. */
    private fun billed(
        invoiceId: String,
        amount: String,
        currency: Currency,
    ) {
        billing.amounts[UUID.fromString(invoiceId)] = Money(BigDecimal(amount), currency)
    }

    private fun report(
        who: Member,
        name: String,
        query: String = "",
    ): Answer = read("reports/$name$query", who)

    private fun rows(answer: Answer) = answer.body!!["rows"].toList()

    @Test
    fun `workload, utilisation and WIP follow the capacity formula, time entries and absences`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        away(firm, joined(me), monday.plusDays(1), monday.plusDays(1))
        val client = someone()
        val jobId = someone()
        planned(firm, PlanSpec(jobId, client, me.sub, monday.plusDays(2), "10"))
        timeLogged(firm, EntrySpec(me.sub, monday, 120, jobId, client))
        timeLogged(firm, EntrySpec(me.sub, monday, 60, billable = false))
        val period = "?from=$monday&to=${monday.plusDays(6)}"

        val workload = report(partner, "workload", period)
        workload.status shouldBe 200
        val line = rows(workload).single()
        line["memberId"].asText() shouldBe me.sub
        line["openJobs"].asInt() shouldBe 1
        line["plannedHours"].asText() shouldBe "8.00"
        line["capacityHours"].asText() shouldBe "32.00"
        line["absenceHours"].asText() shouldBe "8.00"
        workload.body!!["totals"]["plannedHours"].asText() shouldBe "8.00"
        workload.body!!["from"].asText() shouldBe monday.toString()

        val utilisation = rows(report(partner, "utilisation", period)).single()
        utilisation["billableHours"].asText() shouldBe "2.00"
        utilisation["availableHours"].asText() shouldBe "32.00"

        val wip = rows(report(partner, "wip", period)).single()
        wip["clientId"].asText() shouldBe client
        wip["openJobs"].asInt() shouldBe 1
        wip["unbilledHours"].asText() shouldBe "2.00"
        rows(report(partner, "wip", "$period&member=${someone()}")).shouldBeEmpty()
    }

    @Test
    fun `revenue and aging sum money per currency, never mixing BGN and EUR, and leave out credited invoices`() {
        val firm = newFirm()
        val partner = partner(firm)
        val outsider = accountant(firm)
        val leva = someone()
        val euro = someone()
        val first = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(first, leva, today.minusDays(40)))
        billed(first, "100.00", Currency.BGN)
        val second = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(second, euro, today.plusDays(5)))
        billed(second, "50.50", Currency.EUR)
        val paid = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(paid, euro, today.plusDays(5)))
        invoice(firm, BillingEvents.FIRM_INVOICE_PAID, InvoiceSpec(paid, euro))
        billed(paid, "20.00", Currency.EUR)
        val credited = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(credited, euro, today.plusDays(5)))
        invoice(firm, BillingEvents.FIRM_INVOICE_CREDITED, InvoiceSpec(credited, euro))
        billed(credited, "30.00", Currency.EUR)
        val day = "?from=$today&to=$today"

        val revenue = report(partner, "revenue", day)
        revenue.status shouldBe 200
        revenue.body!!.has("partial") shouldBe false
        billing.lastToken shouldBe partner.token
        val byCurrency = rows(revenue).associateBy { it["currency"].asText() }
        byCurrency.keys shouldBe setOf("BGN", "EUR")
        byCurrency["BGN"]!!["issued"]["amount"].asText() shouldBe "100.00"
        byCurrency["BGN"]!!["unpaid"]["amount"].asText() shouldBe "100.00"
        byCurrency["EUR"]!!["invoicesIssued"].asInt() shouldBe 2
        byCurrency["EUR"]!!["issued"]["amount"].asText() shouldBe "70.50"
        byCurrency["EUR"]!!["paid"]["amount"].asText() shouldBe "20.00"
        byCurrency["EUR"]!!["unpaid"]["amount"].asText() shouldBe "50.50"
        byCurrency["EUR"]!!["unpaid"]["currency"].asText() shouldBe "EUR"
        revenue.body!!["totals"]["amount.EUR"].asText() shouldBe "70.50"

        val aging = report(partner, "aging", day)
        rows(aging).map { "${it["clientId"].asText()}:${it["bucket"].asText()}:${it["amount"]["amount"].asText()}" }.toSet() shouldBe
            setOf("$leva:d31_60:100.00", "$euro:current:50.50")
        aging.body!!["totals"]["amount.BGN"].asText() shouldBe "100.00"
        aging.body!!["totals"]["amount.EUR"].asText() shouldBe "50.50"

        restrict(firm, euro, partner.sub)
        rows(report(outsider, "aging", day)).map { it["clientId"].asText() } shouldContainExactly listOf(leva)
        rows(report(outsider, "revenue", day)).map { it["currency"].asText() } shouldContainExactly listOf("BGN")
        rows(report(partner(newFirm()), "revenue", day)).shouldBeEmpty()
    }

    @Test
    fun `an invoice billing-service does not return, because it is hidden there, is left out of the amounts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val known = someone()
        val hidden = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(known, client, today.plusDays(3)))
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(hidden, client, today.plusDays(3)))
        billed(known, "10.00", Currency.EUR)
        val aging = report(partner, "aging", "?from=$today&to=$today")
        rows(aging).single()["invoices"].asInt() shouldBe 1
        aging.body!!["totals"]["amount.EUR"].asText() shouldBe "10.00"
    }

    @Test
    fun `when billing-service is down the amount reports answer with no rows and partial amounts, the others stay whole`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val invoiceId = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(invoiceId, client, today.minusDays(3)))
        billed(invoiceId, "10.00", Currency.EUR)
        planned(firm, PlanSpec(someone(), client, partner.sub, today, "4"))
        billing.down = true
        try {
            val day = "?from=$today&to=$today"
            listOf("aging", "revenue").forEach { name ->
                val answer = report(partner, name, day)
                answer.status shouldBe 200
                answer.body!!["partial"].map { it.asText() } shouldBe listOf("amounts")
                rows(answer).shouldBeEmpty()
                answer.body!!["totals"].has("amount.EUR") shouldBe false
            }
            report(partner, "aging", day).body!!["totals"]["invoices"].asInt() shouldBe 1
            val workload = report(partner, "workload", day)
            workload.status shouldBe 200
            workload.body!!.has("partial") shouldBe false
        } finally {
            billing.down = false
        }
    }

    @Test
    fun `no amount is ever kept, and a legacy issued event with a total is read for its ids only`() {
        val firm = newFirm()
        val invoiceId = someone()
        val legacy =
            mapOf(
                "eventId" to someone(),
                "occurredAt" to TEST_NOW.toString(),
                "firmId" to firm,
                "invoiceId" to invoiceId,
                "clientId" to someone(),
                "total" to "999.99",
                "currency" to "EUR",
                "dueDate" to today.plusDays(1).toString(),
            )
        deliver(BillingEvents.FIRM_INVOICE_ISSUED, legacy)
        val columns =
            jdbc
                .sql(
                    "select column_name from information_schema.columns where table_name = 'invoice_fact' and table_schema = current_schema()",
                ).query(String::class.java)
                .list()
        columns.none { it == "total" || it == "currency" } shouldBe true
        inFirm(firm) {
            jdbc
                .sql(
                    "select count(*) from invoice_fact where invoice_id = cast(? as uuid)",
                ).param(invoiceId)
                .query(Long::class.javaObjectType)
                .single()
        } shouldBe 1L
    }

    @Test
    fun `deadlines count met, late, missed and open jobs, and the deadlines at risk name their days left`() {
        val firm = newFirm()
        val partner = partner(firm)
        val me = accountant(firm)
        val client = someone()
        job(firm, JobSpec(client, "filed", me.sub, due = today.plusDays(3)))
        job(firm, JobSpec(client, "filed", me.sub, due = today.minusDays(2)))
        val missed = job(firm, JobSpec(client, "in_progress", me.sub, due = today.minusDays(1)))
        val done = job(firm, JobSpec(client, "invoiced", me.sub, due = today.plusDays(1)))
        job(firm, JobSpec(client, "in_progress", me.sub, due = today.plusDays(5)))
        val deadline = UUID.randomUUID()
        val alert = DeadlineAlert(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, deadline, 1, UUID.fromString(missed))
        deliver(WorkEvents.DEADLINE_MISSED, alert)
        val soon = DeadlineAlert(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.randomUUID(), 1, UUID.fromString(done))
        deliver(WorkEvents.DEADLINE_DUE_SOON, soon)

        val outcomes = rows(report(partner, "deadlines", "?from=${today.minusDays(5)}&to=${today.plusDays(10)}")).single()
        outcomes["memberId"].asText() shouldBe me.sub
        listOf("met", "late", "missed", "open").map { outcomes[it].asInt() } shouldContainExactly listOf(2, 1, 1, 1)

        val risk = report(partner, "deadlines-at-risk")
        val row = rows(risk).single()
        row["deadlineId"].asText() shouldBe deadline.toString()
        row["assigneeId"].asText() shouldBe me.sub
        row["clientId"].asText() shouldBe client
        row["state"].asText() shouldBe "missed"
        row["daysLeft"].asInt() shouldBe -1
        risk.body!!["totals"]["missed"].asText() shouldBe "1"
        restrict(firm, client, partner.sub)
        rows(report(accountant(firm), "deadlines-at-risk")).shouldBeEmpty()
    }

    @Test
    fun `a deadline that is over leaves the risk report, a late warning does not bring it back, and one that moved returns`() {
        val firm = newFirm()
        val partner = partner(firm)
        val firmId = UUID.fromString(firm)
        val client = UUID.fromString(someone())
        val met = UUID.randomUUID()
        val moved = UUID.randomUUID()
        val before = TEST_NOW.minusSeconds(60)
        listOf(met, moved).forEach {
            deliver(WorkEvents.DEADLINE_MISSED, DeadlineAlert(UUID.randomUUID(), before, firmId, null, it, 1, null, client))
        }
        rows(report(partner, "deadlines-at-risk")).size shouldBe 2

        deliver(WorkEvents.DEADLINE_CLOSED, DeadlineClosed(UUID.randomUUID(), TEST_NOW, firmId, null, met, null, client))
        deliver(WorkEvents.DEADLINE_MISSED, DeadlineAlert(UUID.randomUUID(), before, firmId, null, met, 1, null, client))
        // the same pass closes the old date and warns about the new one; the two may arrive in any order
        deliver(WorkEvents.DEADLINE_DUE_SOON, DeadlineAlert(UUID.randomUUID(), TEST_NOW, firmId, null, moved, 6, null, client))
        deliver(WorkEvents.DEADLINE_CLOSED, DeadlineClosed(UUID.randomUUID(), TEST_NOW, firmId, null, moved, null, client))
        val row = rows(report(partner, "deadlines-at-risk")).single()
        row["deadlineId"].asText() shouldBe moved.toString()
        row["state"].asText() shouldBe "due_soon"
    }

    @Test
    fun `the AML report needs aml read, reception reads no reports, and bad names and periods are refused`() {
        val firm = newFirm()
        val partner = partner(firm)
        val event =
            AmlFileEvent(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.randomUUID(), UUID.randomUUID(), "high")
        deliver(ComplianceEvents.AML_SUBMITTED, event)
        rows(report(partner, "aml")).map { "${it["state"].asText()}:${it["files"].asInt()}" } shouldContainExactly listOf("submitted:1")
        report(member(firm, "read-only"), "aml").run {
            status shouldBe 403
            code shouldBe "permission_missing"
        }
        report(member(firm, "read-only"), "wip").status shouldBe 200
        report(member(firm, "reception"), "wip").status shouldBe 403
        report(partner, "nope").status shouldBe 404
        report(partner, "wip", "?from=$today&to=${today.minusDays(1)}").code shouldBe "invalid_period"
        report(partner, "wip", "?from=2026-13-01").code shouldBe "invalid_period"
        report(partner, "wip", "?from=${today.minusDays(400)}&to=$today").code shouldBe "period_too_long"
        report(partner, "wip", "?client=nope").code shouldBe "invalid_client"
    }
}
