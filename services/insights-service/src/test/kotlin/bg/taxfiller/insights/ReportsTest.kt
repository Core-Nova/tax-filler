package bg.taxfiller.insights

import bg.taxfiller.common.WeekCapacity
import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A firm invoice as billing's events name it (total, currency and due date on the issued event only). */
data class InvoiceSpec(
    val invoiceId: String,
    val clientId: String,
    val total: String? = null,
    val currency: String? = null,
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
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(spec.invoiceId),
                UUID.fromString(spec.clientId),
                total = spec.total,
                currency = spec.currency,
                dueDate = spec.dueDate,
            )
        deliver(subject, event)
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
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(first, leva, "100.00", "BGN", today.minusDays(40)))
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(someone(), euro, "50.50", "EUR", today.plusDays(5)))
        val paid = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(paid, euro, "20.00", "EUR", today.plusDays(5)))
        invoice(firm, BillingEvents.FIRM_INVOICE_PAID, InvoiceSpec(paid, euro))
        val credited = someone()
        invoice(firm, BillingEvents.FIRM_INVOICE_ISSUED, InvoiceSpec(credited, euro, "30.00", "EUR", today.plusDays(5)))
        invoice(firm, BillingEvents.FIRM_INVOICE_CREDITED, InvoiceSpec(credited, euro))
        val day = "?from=$today&to=$today"

        val revenue = report(partner, "revenue", day)
        revenue.status shouldBe 200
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
        val alert = DeadlineAlert(UUID.randomUUID(), Instant.now(), UUID.fromString(firm), null, deadline, 1, UUID.fromString(missed))
        deliver(WorkEvents.DEADLINE_MISSED, alert)
        val soon = DeadlineAlert(UUID.randomUUID(), Instant.now(), UUID.fromString(firm), null, UUID.randomUUID(), 1, UUID.fromString(done))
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
    fun `the AML report needs aml read, reception reads no reports, and bad names and periods are refused`() {
        val firm = newFirm()
        val partner = partner(firm)
        val event =
            AmlFileEvent(UUID.randomUUID(), Instant.now(), UUID.fromString(firm), null, UUID.randomUUID(), UUID.randomUUID(), "high")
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
