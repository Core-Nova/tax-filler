package bg.taxfiller.insights

import bg.taxfiller.messaging.AmlFileEvent
import bg.taxfiller.messaging.ApprovalAnswered
import bg.taxfiller.messaging.ApprovalRequested
import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.PoaExpiring
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.TimesheetSubmitted
import bg.taxfiller.messaging.TriageItemChanged
import bg.taxfiller.messaging.TriageItemCreated
import bg.taxfiller.messaging.WorkEvents
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.temporal.IsoFields
import java.util.UUID

/** `GET /v1/today/{memberId}`: the counts of a member's day, filtered by access, from the events of the other services. */
class TodayTest : InsightsTestBase() {
    private fun isoWeek(): String = "%d-W%02d".format(today.get(IsoFields.WEEK_BASED_YEAR), today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR))

    private fun approvalAsked(
        firm: String,
        by: String,
        clientId: String,
        approvalId: UUID = UUID.randomUUID(),
    ): UUID {
        val event =
            ApprovalRequested(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                by,
                approvalId,
                UUID.fromString(clientId),
                UUID.randomUUID(),
            )
        deliver(WorkEvents.APPROVAL_REQUESTED, event)
        return approvalId
    }

    private fun weekSubmitted(
        firm: String,
        memberId: String,
        minutes: Int,
    ) {
        val event =
            TimesheetSubmitted(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                memberId,
                UUID.fromString(memberId),
                isoWeek(),
                minutes,
            )
        deliver(WorkEvents.TIMESHEET_SUBMITTED, event)
    }

    private fun invoice(
        firm: String,
        clientId: String,
        subject: String,
        invoiceId: UUID = UUID.randomUUID(),
    ): UUID {
        val event =
            FirmInvoiceEvent(
                eventId = UUID.randomUUID(),
                occurredAt = TEST_NOW,
                firmId = UUID.fromString(firm),
                actorId = null,
                invoiceId = invoiceId,
                clientId = UUID.fromString(clientId),
            )
        deliver(subject, event)
        return invoiceId
    }

    @Test
    fun `a member's day counts their open, due and overdue work, reviews, approvals and their week`() {
        val firm = newFirm()
        val me = accountant(firm)
        val other = accountant(firm)
        val client = someone()
        job(firm, JobSpec(client, "in_progress", me.sub, other.sub, today))
        job(firm, JobSpec(client, "waiting", me.sub, null, today.minusDays(2)))
        job(firm, JobSpec(client, "in_progress", me.sub, null, today.plusDays(3)))
        job(firm, JobSpec(client, "filed", me.sub, other.sub, today.minusDays(5)))
        job(firm, JobSpec(client, "review", other.sub, me.sub, today.plusDays(20)))
        job(firm, JobSpec(client, "in_progress", other.sub, null, today))
        val answered = approvalAsked(firm, me.sub, client)
        approvalAsked(firm, me.sub, client)
        approvalAsked(firm, other.sub, client)
        deliver(
            WorkEvents.APPROVAL_ANSWERED,
            ApprovalAnswered(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, answered, UUID.fromString(client), "approved"),
        )
        weekSubmitted(firm, me.sub, 150)

        val day = today(me).also { it.status shouldBe 200 }
        day.body!!["memberId"].asText() shouldBe me.sub
        day.count("myWork.open") shouldBe 3
        day.count("myWork.dueToday") shouldBe 1
        day.count("myWork.overdue") shouldBe 1
        day.count("waitingForMyReview.jobs") shouldBe 1
        day.count("waitingForMyReview.approvals") shouldBe 1
        day.count("waitingForMyReview.timesheets") shouldBe 0
        day.count("risk.atRisk") shouldBe 2
        day.body!!["myTimeThisWeek"]["hours"].asText() shouldBe "2.50"
        day.body!!["myTimeThisWeek"]["targetHours"].asText() shouldBe "40.00"
        day.body!!["myTimeThisWeek"]["submitted"].asBoolean() shouldBe true
        day.body!!["myTimeThisWeek"]["weekStart"].asText() shouldBe today.with(java.time.DayOfWeek.MONDAY).toString()
        day.body!!.has("invoices") shouldBe true
        day.count("invoices.unpaid") shouldBe 0
    }

    @Test
    fun `an older or repeated event changes nothing, and an event from before AX12 keeps who works on the job`() {
        val firm = newFirm()
        val me = accountant(firm)
        val client = someone()
        val now = TEST_NOW
        val jobId = job(firm, JobSpec(client, "in_progress", me.sub, null, today, at = now))
        job(firm, JobSpec(client, "in_progress", me.sub, null, today, jobId = jobId, at = now))
        job(firm, JobSpec(client, "filed", me.sub, null, today, jobId = jobId, at = now.minusSeconds(60)))
        today(me).count("myWork.open") shouldBe 1
        val legacy =
            mapOf(
                "eventId" to someone(),
                "occurredAt" to now.plusSeconds(1).toString(),
                "firmId" to firm,
                "actorId" to null,
                "jobId" to jobId,
                "memberIds" to listOf(me.sub),
            )
        deliver(WorkEvents.JOB_ASSIGNED, legacy)
        today(me).count("myWork.dueToday") shouldBe 1
        val assigned =
            JobAssigned(
                UUID.randomUUID(),
                now.plusSeconds(2),
                UUID.fromString(firm),
                null,
                UUID.fromString(jobId),
                listOf(someone()),
                UUID.fromString(client),
                "in_progress",
                someone(),
                null,
                today,
            )
        deliver(WorkEvents.JOB_ASSIGNED, assigned)
        today(me).count("myWork.open") shouldBe 0
    }

    @Test
    fun `a restricted client counts only for the members assigned to it and roles that see restricted clients`() {
        val firm = newFirm()
        val me = accountant(firm)
        val partner = partner(firm)
        joined(me)
        val hidden = someone()
        job(firm, JobSpec(hidden, "in_progress", me.sub, null, today))
        job(firm, JobSpec(someone(), "in_progress", me.sub, null, today))
        invoice(firm, hidden, BillingEvents.FIRM_INVOICE_ISSUED)
        restrict(firm, hidden, someone())

        today(me).count("myWork.open") shouldBe 1
        today(me).count("invoices.unpaid") shouldBe 0
        today(partner, me.sub).count("myWork.open") shouldBe 2
        today(partner, me.sub).count("invoices.unpaid") shouldBe 1
        restrict(firm, hidden, me.sub)
        today(me).count("myWork.open") shouldBe 2
    }

    @Test
    fun `another member's day is a partner's, of a member of the same firm`() {
        val firm = newFirm()
        val me = accountant(firm)
        val colleague = accountant(firm)
        joined(colleague)
        today(me, colleague.sub).run {
            status shouldBe 403
            code shouldBe "permission_missing"
        }
        today(member(firm, "reception"), colleague.sub).code shouldBe "permission_missing"
        today(partner(firm), colleague.sub).status shouldBe 200
        val stranger = accountant(newFirm())
        joined(stranger)
        today(partner(firm), stranger.sub).run {
            status shouldBe 404
            code shouldBe "not_found"
        }
        today(partner(firm), "not-a-uuid").status shouldBe 404
        today(member(firm, "contact")).status shouldBe 404
    }

    @Test
    fun `invoices, AML files and timesheets to approve are counted only for roles that read them`() {
        val firm = newFirm()
        val partner = partner(firm)
        val reception = member(firm, "reception")
        val accountant = accountant(firm)
        val client = someone()
        invoice(firm, client, BillingEvents.FIRM_INVOICE_ISSUED)
        val overdue = invoice(firm, client, BillingEvents.FIRM_INVOICE_ISSUED)
        invoice(firm, client, BillingEvents.FIRM_INVOICE_OVERDUE, overdue)
        val paid = invoice(firm, client, BillingEvents.FIRM_INVOICE_ISSUED)
        invoice(firm, client, BillingEvents.FIRM_INVOICE_PAID, paid)
        val aml = UUID.randomUUID()
        deliver(
            ComplianceEvents.AML_SUBMITTED,
            AmlFileEvent(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, aml, UUID.fromString(client), "low"),
        )
        weekSubmitted(firm, accountant.sub, 60)

        today(partner).run {
            count("invoices.unpaid") shouldBe 2
            count("invoices.overdue") shouldBe 1
            count("risk.amlDue") shouldBe 1
            count("waitingForMyReview.timesheets") shouldBe 1
        }
        today(reception).run {
            status shouldBe 200
            body!!.has("invoices") shouldBe false
            count("risk.amlDue") shouldBe 0
            count("waitingForMyReview.timesheets") shouldBe 0
        }
        today(accountant).count("waitingForMyReview.timesheets") shouldBe 0
        deliver(
            ComplianceEvents.AML_APPROVED,
            AmlFileEvent(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), partner.sub, aml, UUID.fromString(client), "low"),
        )
        today(partner).count("risk.amlDue") shouldBe 0
    }

    @Test
    fun `missed deadlines on the member's jobs and expiring powers of attorney are risks`() {
        val firm = newFirm()
        val me = accountant(firm)
        val client = someone()
        val jobId = job(firm, JobSpec(client, "in_progress", me.sub, null, today.plusDays(30)))
        val missed =
            DeadlineAlert(UUID.randomUUID(), TEST_NOW, UUID.fromString(firm), null, UUID.randomUUID(), 2, UUID.fromString(jobId))
        deliver(WorkEvents.DEADLINE_MISSED, missed)
        val poa =
            PoaExpiring(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(client),
                today.plusDays(10),
            )
        deliver(PracticeEvents.POA_EXPIRING, poa)
        val later =
            PoaExpiring(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.fromString(client),
                today.plusDays(90),
            )
        deliver(PracticeEvents.POA_EXPIRING, later)

        today(me).run {
            count("risk.missed") shouldBe 1
            count("risk.expiring") shouldBe 1
        }
        inFirm(firm) { jdbc.sql("select client_id from deadline_fact").query(UUID::class.java).single() }.toString() shouldBe client
    }

    @Test
    fun `triage assigned to the member counts until done, and the week's hours follow the time entries`() {
        val firm = newFirm()
        val me = accountant(firm)
        val item = UUID.randomUUID()
        val f = UUID.fromString(firm)
        deliver(ConversationEvents.TRIAGE_ITEM_CREATED, TriageItemCreated(UUID.randomUUID(), TEST_NOW, f, null, item, "email"))
        today(me).count("myWork.triage") shouldBe 0
        val assigned = TriageItemChanged(UUID.randomUUID(), TEST_NOW.plusSeconds(1), f, me.sub, item, "assigned", me.sub, null)
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, assigned)
        today(me).count("myWork.triage") shouldBe 1
        today(member(firm, "read-only"), me.sub).status shouldBe 403
        val hidden = someone()
        val other =
            TriageItemChanged(
                UUID.randomUUID(),
                TEST_NOW.plusSeconds(1),
                f,
                me.sub,
                UUID.randomUUID(),
                "assigned",
                me.sub,
                UUID.fromString(hidden),
            )
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, other)
        restrict(firm, hidden, someone())
        today(me).count("myWork.triage") shouldBe 1
        val done = TriageItemChanged(UUID.randomUUID(), TEST_NOW.plusSeconds(2), f, me.sub, item, "done", me.sub, null)
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, done)
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, assigned)
        today(me).count("myWork.triage") shouldBe 0
        // reassigned to someone else, then an older assignment is read late: it stays with the newer member
        val second = UUID.randomUUID()
        val assign = { to: String, at: Long ->
            TriageItemChanged(UUID.randomUUID(), TEST_NOW.plusSeconds(at), f, me.sub, second, "assigned", to, null)
        }
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, assign(someone(), 9))
        deliver(ConversationEvents.TRIAGE_ITEM_CHANGED, assign(me.sub, 5))
        today(me).count("myWork.triage") shouldBe 0

        val entry = timeLogged(firm, EntrySpec(me.sub, today, 90))
        timeLogged(firm, EntrySpec(me.sub, today, 30))
        timeLogged(firm, EntrySpec(me.sub, today.minusDays(14), 600))
        today(me).body!!["myTimeThisWeek"]["hours"].asText() shouldBe "2.00"
        timeLogged(firm, EntrySpec(me.sub, today, 90, entryId = entry, deleted = true))
        today(me).body!!["myTimeThisWeek"]["hours"].asText() shouldBe "0.50"
    }
}
