package bg.taxfiller.work.unit

import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.AutomationKind
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.MeetingKind
import bg.taxfiller.work.model.NraLetterKind
import bg.taxfiller.work.model.RecordKinds
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/** The state machines of the other record types: tasks, timesheets, NRA letters, deadlines, requests, meetings, approvals. */
class OtherMachinesTest {
    private val me = UUID.randomUUID().toString()
    private val other = UUID.randomUUID().toString()

    @Test
    fun `a task goes open, in progress, done and can be reopened`() {
        TaskKind.machine.targetOf("open", "start") shouldBe "in_progress"
        TaskKind.machine.targetOf("in_progress", "done") shouldBe "done"
        TaskKind.machine.targetOf("open", "done") shouldBe "done"
        TaskKind.machine.targetOf("done", "reopen") shouldBe "open"
        TaskKind.machine.targetOf("cancelled", "reopen") shouldBe "open"
        TaskKind.machine.targetOf("in_progress", "back") shouldBe "open"
    }

    @Test
    fun `a done task cannot be cancelled or started`() {
        TaskKind.machine.targetOf("done", "cancel") shouldBe null
        TaskKind.machine.targetOf("done", "start") shouldBe null
        TaskKind.machine.targetOf("cancelled", "done") shouldBe null
    }

    @Test
    fun `a task is assigned through assigneeId and the system owns its source`() {
        TaskKind.assigneeField shouldBe "assigneeId"
        TaskKind.readOnlyFields.contains(TaskKind.SOURCE_REF) shouldBe true
    }

    @Test
    fun `a timesheet is submitted only by its own member`() {
        val sheet = aRecord("open", """{"memberId":"$me"}""", clientId = null)
        TimesheetKind.machine.move("open", "submitted", contextOf(member(me, "assistant"), sheet)).key shouldBe "submit"
        shouldThrow<ForbiddenException> {
            TimesheetKind.machine.move("open", "submitted", contextOf(member(other, "partner"), sheet))
        }.code shouldBe "permission_missing"
    }

    @Test
    fun `a timesheet is never approved by its own member`() {
        val sheet = aRecord("submitted", """{"memberId":"$me"}""", clientId = null)
        shouldThrow<ForbiddenException> {
            TimesheetKind.machine.move("submitted", "approved", contextOf(member(me, "partner"), sheet))
        }.code shouldBe "reviewer_must_differ"
        TimesheetKind.machine.move("submitted", "approved", contextOf(member(other, "partner"), sheet)).key shouldBe "approve"
    }

    @Test
    fun `a submitted week is sent back with a comment and an approved one is final`() {
        val sheet = aRecord("submitted", """{"memberId":"$me"}""", clientId = null)
        TimesheetKind.machine.move("submitted", "open", contextOf(member(other, "partner"), sheet)).input shouldBe listOf("comment")
        TimesheetKind.machine.targetOf("approved", "sendback") shouldBe null
        TimesheetKind.machine.targetOf("approved", "submit") shouldBe null
    }

    @Test
    fun `a timesheet is locked from submission on but still moves`() {
        TimesheetKind.ownLock(aRecord("open", clientId = null)) shouldBe null
        TimesheetKind.ownLock(aRecord("submitted", clientId = null))?.reason?.key shouldBe "timesheet_submitted"
        TimesheetKind.ownLock(aRecord("approved", clientId = null))?.reason?.key shouldBe "timesheet_submitted"
        TimesheetKind.movesWhenLocked shouldBe true
        TimesheetKind.editable shouldBe false
        TimesheetKind.deletable shouldBe false
    }

    @Test
    fun `a time entry has no moves and is locked once its week is submitted`() {
        TimeEntryKind.machine.targetOf("open", "submit") shouldBe null
        TimeEntryKind.ownLock(aRecord("open")) shouldBe null
        TimeEntryKind.ownLock(aRecord("submitted"))?.reason?.key shouldBe "timesheet_submitted"
        TimeEntryKind.ownLock(aRecord("approved"))?.reason?.key shouldBe "timesheet_submitted"
        TimeEntryKind.readOnlyFields shouldBe setOf("week", "source")
    }

    @Test
    fun `an NRA letter is approved by a partner who did not draft it`() {
        val letter = aRecord("approval", """{"ownerId":"$me"}""")
        shouldThrow<ForbiddenException> {
            NraLetterKind.machine.move("approval", "filed", contextOf(member(me, "partner"), letter))
        }.code shouldBe "reviewer_must_differ"
        NraLetterKind.machine.move("approval", "filed", contextOf(member(other, "partner"), letter)).key shouldBe "approve"
        NraLetterKind.machine.move("approval", "filed", contextOf(member(me, "partner"), letter, sole = true)).key shouldBe "approve"
    }

    @Test
    fun `an NRA letter is drafted, sent for approval, filed and closed`() {
        val machine = NraLetterKind.machine
        machine.targetOf("received", "start") shouldBe "drafting"
        machine.targetOf("drafting", "toapproval") shouldBe "approval"
        machine.targetOf("approval", "sendback") shouldBe "drafting"
        machine.targetOf("filed", "close") shouldBe "closed"
        machine.targetOf("received", "toapproval") shouldBe null
        NraLetterKind.deletable shouldBe false
    }

    @Test
    fun `a deadline is met or missed and either can be reopened`() {
        DeadlineKind.machine.targetOf("upcoming", "met") shouldBe "met"
        DeadlineKind.machine.targetOf("upcoming", "miss") shouldBe "missed"
        DeadlineKind.machine.targetOf("met", "reopen") shouldBe "upcoming"
        DeadlineKind.machine.targetOf("missed", "reopen") shouldBe "upcoming"
        DeadlineKind.machine.targetOf("met", "miss") shouldBe null
    }

    @Test
    fun `a request can be cancelled while open and reopened to sent`() {
        RequestKind.OPEN.forEach { RequestKind.machine.targetOf(it, "cancel") shouldBe "cancelled" }
        RequestKind.machine.targetOf("complete", "cancel") shouldBe null
        RequestKind.machine.targetOf("cancelled", "reopen") shouldBe "sent"
        RequestKind.machine.targetOf("sent", "view") shouldBe "viewed"
        RequestKind.machine.targetOf("partial", "view") shouldBe null
    }

    @Test
    fun `partial and complete are not moves a member can make`() {
        listOf("partial", "complete").forEach { target ->
            RequestKind.machine.statuses.contains(target) shouldBe true
            listOf("sent", "viewed", "partial").forEach { from ->
                shouldThrow<TransitionNotAllowedException> {
                    RequestKind.machine.move(from, target, contextOf(member(me, "partner"), aRecord(from)))
                }
            }
        }
    }

    @Test
    fun `a meeting is accepted, done or cancelled and a cancelled one is rescheduled`() {
        val machine = MeetingKind.machine
        machine.targetOf("scheduled", "accept") shouldBe "accepted"
        machine.targetOf("accepted", "done") shouldBe "done"
        machine.targetOf("scheduled", "done") shouldBe null
        machine.targetOf("scheduled", "cancel") shouldBe "cancelled"
        machine.targetOf("accepted", "cancel") shouldBe "cancelled"
        machine.targetOf("cancelled", "reschedule") shouldBe "scheduled"
        machine.targetOf("done", "cancel") shouldBe null
    }

    @Test
    fun `an approval is resent after a query only and the client answers through its own machine`() {
        ApprovalKind.machine.targetOf("query", "resend") shouldBe "sent"
        ApprovalKind.machine.targetOf("sent", "resend") shouldBe null
        ApprovalKind.machine.targetOf("sent", "approve") shouldBe null
        ApprovalKind.answers.targetOf("sent", "approve") shouldBe "approved"
        ApprovalKind.answers.targetOf("sent", "question") shouldBe "query"
        ApprovalKind.answers.targetOf("approved", "approve") shouldBe null
        ApprovalKind.answers.targetOf("query", "approve") shouldBe null
    }

    @Test
    fun `templates and automations pause and resume and belong to no client`() {
        JobTemplateKind.machine.targetOf("active", "pause") shouldBe "paused"
        JobTemplateKind.machine.targetOf("paused", "resume") shouldBe "active"
        JobTemplateKind.machine.targetOf("paused", "pause") shouldBe null
        AutomationKind.machine.targetOf("on", "pause") shouldBe "off"
        AutomationKind.machine.targetOf("off", "resume") shouldBe "on"
        JobTemplateKind.clientOf(aRecord("active")) shouldBe null
        AutomationKind.clientOf(aRecord("on")) shouldBe null
    }

    @Test
    fun `every record table has one kind and no other`() {
        val tables = RecordKinds.ALL.let { kinds -> RecordTables.ALL.map { table -> table to kinds } }
        tables.size shouldBe 13
        listOf(
            "job",
            "task",
            "request",
            "meeting",
            "slot",
            "nra_letter",
            "approval",
            "deadline",
            "time_entry",
            "timesheet",
            "automation",
            "job_template",
            "registration",
        ).forEach { RecordKinds.ALL.of(it)?.type shouldBe it }
        RecordKinds.ALL.of("invoice") shouldBe null
    }
}
