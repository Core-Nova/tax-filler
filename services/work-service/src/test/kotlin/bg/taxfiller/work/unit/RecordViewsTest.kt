package bg.taxfiller.work.unit

import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.service.RecordViews
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID

/** What a caller is offered on a record: moves by permission and guard, edit and delete, and nothing on a locked one. */
class RecordViewsTest {
    private class Firm(
        val active: List<String>,
    ) : MemberCalendar {
        override fun activeMembers(firmId: UUID) = active

        override fun absences(
            firmId: UUID,
            from: LocalDate,
            to: LocalDate,
        ): List<Pair<String?, MemberAbsenceRow>> = emptyList()
    }

    private val me = UUID.randomUUID().toString()
    private val other = UUID.randomUUID().toString()

    private fun keys(
        views: RecordViews,
        caller: Caller,
        record: bg.taxfiller.work.model.StoredRecord,
        kind: bg.taxfiller.work.model.RecordKind = JobKind,
    ) = views.view(kind, caller, record).actions.map { it.key }

    @Test
    fun `a partner on an open job is offered its moves, edit and delete`() {
        val views = RecordViews(Firm(listOf(me, other)))
        keys(views, member(me, "partner"), aRecord(JobKind.WAITING)) shouldBe listOf("start", "edit", "delete")
    }

    @Test
    fun `a role without the write permission is offered no edit or delete`() {
        val views = RecordViews(Firm(listOf(me, other)))
        val actions = keys(views, member(me, "viewer"), aRecord(JobKind.WAITING))
        actions.contains("edit") shouldBe false
        actions.contains("delete") shouldBe false
    }

    @Test
    fun `a filed job is offered nothing to a member`() {
        val views = RecordViews(Firm(listOf(me, other)))
        keys(views, member(me, "partner"), aRecord(JobKind.FILED)) shouldBe emptyList()
        views
            .view(JobKind, member(me, "partner"), aRecord(JobKind.FILED))
            .lock
            ?.reason
            ?.key shouldBe "job_filed"
    }

    @Test
    fun `the preparer is not offered to approve in a firm of two`() {
        val views = RecordViews(Firm(listOf(me, other)))
        val job = aRecord(JobKind.REVIEW, """{"preparerId":"$me"}""")
        keys(views, member(me, "partner"), job).contains("approve") shouldBe false
        keys(views, member(other, "partner"), job).contains("approve") shouldBe true
    }

    @Test
    fun `the only member of a firm is offered to approve their own job`() {
        val views = RecordViews(Firm(listOf(me)))
        keys(views, member(me, "partner"), aRecord(JobKind.REVIEW, """{"preparerId":"$me"}""")).contains("approve") shouldBe true
    }

    @Test
    fun `being sole is read once and only when a guard asks`() {
        var asked = 0
        val counting =
            object : MemberCalendar by Firm(listOf(me)) {
                override fun activeMembers(firmId: UUID): List<String> {
                    asked++
                    return listOf(me)
                }
            }
        val views = RecordViews(counting)
        views.views(TaskKind, member(me, "partner"), listOf(aRecord("open"), aRecord("open")))
        asked shouldBe 0
        views.views(
            JobKind,
            member(me, "partner"),
            listOf(aRecord(JobKind.REVIEW, """{"preparerId":"$me"}"""), aRecord(JobKind.REVIEW, """{"preparerId":"$me"}""")),
        )
        asked shouldBe 1
    }

    @Test
    fun `the system is never the sole member and sees no buttons`() {
        val views = RecordViews(Firm(listOf(me)))
        keys(views, Caller.system(UUID.randomUUID()), aRecord(JobKind.WAITING)) shouldBe emptyList()
    }

    @Test
    fun `a submitted timesheet is locked but its moves stay`() {
        val views = RecordViews(Firm(listOf(me, other)))
        val sheet = aRecord("submitted", """{"memberId":"$me"}""", clientId = null)
        val view = views.view(TimesheetKind, member(other, "partner"), sheet)
        view.lock?.reason?.key shouldBe "timesheet_submitted"
        view.actions.map { it.key } shouldBe listOf("approve", "sendback")
    }

    @Test
    fun `an own submitted timesheet cannot be approved by its member`() {
        val views = RecordViews(Firm(listOf(me, other)))
        val sheet = aRecord("submitted", """{"memberId":"$me"}""", clientId = null)
        views.view(TimesheetKind, member(me, "partner"), sheet).actions.map { it.key } shouldBe listOf("sendback")
    }

    @Test
    fun `a timesheet is offered neither edit nor delete`() {
        val views = RecordViews(Firm(listOf(me, other)))
        keys(views, member(me, "partner"), aRecord("open", """{"memberId":"$me"}""", clientId = null), TimesheetKind) shouldBe
            listOf("submit")
    }

    @Test
    fun `a locked record refuses a change`() {
        val views = RecordViews(Firm(listOf(me)))
        shouldThrow<RecordLockedException> { views.requireUnlocked(JobKind, aRecord(JobKind.INVOICED)) }
        views.requireUnlocked(JobKind, aRecord(JobKind.REVIEW))
    }

    @Test
    fun `the status of a view carries its tone`() {
        val views = RecordViews(Firm(emptyList()))
        views.view(JobKind, member(me, "partner"), aRecord(JobKind.FILED)).status.key shouldBe "filed"
    }

    @Test
    fun `the context of a move sees the caller, the record and the input`() {
        val views = RecordViews(Firm(listOf(me)))
        val context = views.context(member(me, "partner"), aRecord(JobKind.REVIEW, """{"preparerId":"$me"}"""), mapOf("a" to 1))
        context.input["a"] shouldBe 1
        context.callerIsAuthor("preparerId") shouldBe true
        context.refuseAuthor("preparerId") shouldBe null
    }
}
