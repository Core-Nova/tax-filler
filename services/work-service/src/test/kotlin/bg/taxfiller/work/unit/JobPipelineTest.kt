package bg.taxfiller.work.unit

import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.WorkPermissions
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/** The job pipeline (AX07): allowed moves, the preparer-is-never-the-reviewer guards and the filed lock. */
class JobPipelineTest {
    private val machine = JobKind.machine
    private val preparer = UUID.randomUUID().toString()
    private val reviewer = UUID.randomUUID().toString()

    private fun job(
        status: String,
        reviewerId: String? = reviewer,
    ) = aRecord(status, """{"preparerId":"$preparer"${reviewerId?.let { ""","reviewerId":"$it"""" } ?: ""}}""")

    @Test
    fun `the happy path has one move per step`() {
        machine.targetOf(JobKind.WAITING, "start") shouldBe JobKind.IN_PROGRESS
        machine.targetOf(JobKind.IN_PROGRESS, "toreview") shouldBe JobKind.REVIEW
        machine.targetOf(JobKind.REVIEW, "approve") shouldBe JobKind.READY
        machine.targetOf(JobKind.READY, "file") shouldBe JobKind.FILED
        machine.targetOf(JobKind.FILED, "invoice") shouldBe JobKind.INVOICED
    }

    @Test
    fun `a client approval step sits between review and ready to file`() {
        machine.targetOf(JobKind.REVIEW, "request-approval") shouldBe JobKind.CLIENT_APPROVAL
        machine.targetOf(JobKind.CLIENT_APPROVAL, "approve") shouldBe JobKind.READY
        machine.targetOf(JobKind.CLIENT_APPROVAL, "sendback") shouldBe JobKind.IN_PROGRESS
    }

    @Test
    fun `a job that waits can only start`() {
        machine.targetOf(JobKind.WAITING, "toreview") shouldBe null
        machine.targetOf(JobKind.WAITING, "file") shouldBe null
        machine.targetOf(JobKind.IN_PROGRESS, "wait") shouldBe JobKind.WAITING
    }

    @Test
    fun `ready to file may go back to review and nothing else goes back`() {
        machine.targetOf(JobKind.READY, "reopen") shouldBe JobKind.REVIEW
        machine.targetOf(JobKind.FILED, "reopen") shouldBe null
        machine.targetOf(JobKind.INVOICED, "reopen") shouldBe null
    }

    @Test
    fun `a filed or invoiced job offers no move but invoice`() {
        val caller = member(preparer, "partner")
        machine.actions(JobKind.INVOICED, contextOf(caller, job(JobKind.INVOICED)), { true }) shouldBe emptyList()
        machine.actions(JobKind.FILED, contextOf(caller, job(JobKind.FILED)), { true }) shouldBe emptyList()
    }

    @Test
    fun `a move with no transition is refused as not allowed`() {
        val context = contextOf(member(reviewer, "partner"), job(JobKind.WAITING))
        shouldThrow<TransitionNotAllowedException> { machine.move(JobKind.WAITING, JobKind.FILED, context) }
        shouldThrow<TransitionNotAllowedException> { machine.move(JobKind.FILED, JobKind.READY, context) }
    }

    @Test
    fun `the preparer cannot approve their own job`() {
        val context = contextOf(member(preparer, "partner"), job(JobKind.REVIEW))
        shouldThrow<ForbiddenException> { machine.move(JobKind.REVIEW, JobKind.READY, context) }.code shouldBe "reviewer_must_differ"
    }

    @Test
    fun `the preparer cannot send back or ask the client either`() {
        val context = contextOf(member(preparer, "partner"), job(JobKind.REVIEW))
        shouldThrow<ForbiddenException> { machine.move(JobKind.REVIEW, JobKind.IN_PROGRESS, context) }.code shouldBe "reviewer_must_differ"
        shouldThrow<ForbiddenException> { machine.move(JobKind.REVIEW, JobKind.CLIENT_APPROVAL, context) }.code shouldBe
            "reviewer_must_differ"
    }

    @Test
    fun `another member approves`() {
        val context = contextOf(member(reviewer, "partner"), job(JobKind.REVIEW))
        machine.move(JobKind.REVIEW, JobKind.READY, context).key shouldBe "approve"
    }

    @Test
    fun `the only member of the firm may approve their own job`() {
        val context = contextOf(member(preparer, "partner"), job(JobKind.REVIEW), sole = true)
        machine.move(JobKind.REVIEW, JobKind.READY, context).key shouldBe "approve"
    }

    @Test
    fun `a job nobody prepared is approved by anyone`() {
        val context = contextOf(member(reviewer, "partner"), aRecord(JobKind.REVIEW, "{}"))
        machine.move(JobKind.REVIEW, JobKind.READY, context).key shouldBe "approve"
    }

    @Test
    fun `to review refuses a named reviewer who prepared the job`() {
        val context = contextOf(member(preparer, "accountant"), job(JobKind.IN_PROGRESS), mapOf(JobKind.REVIEWER_ID to preparer))
        shouldThrow<ForbiddenException> { machine.move(JobKind.IN_PROGRESS, JobKind.REVIEW, context) }.code shouldBe "reviewer_must_differ"
    }

    @Test
    fun `to review takes the reviewer the job already has when none is named`() {
        val context = contextOf(member(preparer, "accountant"), job(JobKind.IN_PROGRESS, reviewerId = preparer))
        shouldThrow<ForbiddenException> { machine.move(JobKind.IN_PROGRESS, JobKind.REVIEW, context) }
    }

    @Test
    fun `to review with a different reviewer goes through`() {
        val context = contextOf(member(preparer, "accountant"), job(JobKind.IN_PROGRESS), mapOf(JobKind.REVIEWER_ID to reviewer))
        machine.move(JobKind.IN_PROGRESS, JobKind.REVIEW, context).input shouldBe listOf(JobKind.REVIEWER_ID)
    }

    @Test
    fun `a job without a preparer counts the sender as the preparer on to review`() {
        val sender = UUID.randomUUID().toString()
        val record = aRecord(JobKind.IN_PROGRESS, "{}")
        val named = contextOf(member(sender, "accountant"), record, mapOf(JobKind.REVIEWER_ID to sender))
        shouldThrow<ForbiddenException> { machine.move(JobKind.IN_PROGRESS, JobKind.REVIEW, named) }
        val other = contextOf(member(sender, "accountant"), record, mapOf(JobKind.REVIEWER_ID to reviewer))
        machine.move(JobKind.IN_PROGRESS, JobKind.REVIEW, other).key shouldBe "toreview"
    }

    @Test
    fun `file asks for the NRA number and time`() {
        val file = machine.move(JobKind.READY, JobKind.FILED, contextOf(member(reviewer, "partner"), job(JobKind.READY)))
        file.input shouldBe listOf(JobKind.NRA_NUMBER, JobKind.FILED_AT)
        file.permission shouldBe WorkPermissions.JOB_FILE
    }

    @Test
    fun `sendback asks for a comment`() {
        val move = machine.move(JobKind.REVIEW, JobKind.IN_PROGRESS, contextOf(member(reviewer, "partner"), job(JobKind.REVIEW)))
        move.input shouldBe listOf(JobKind.COMMENT)
        move.permission shouldBe WorkPermissions.JOB_REVIEW
    }

    @Test
    fun `invoice is the system's move and a member is refused`() {
        val record = job(JobKind.FILED)
        val system = contextOf(Caller.system(FIRM), record)
        machine.move(JobKind.FILED, JobKind.INVOICED, system).key shouldBe "invoice"
        val person = contextOf(member(reviewer, "partner"), record)
        shouldThrow<ForbiddenException> { machine.move(JobKind.FILED, JobKind.INVOICED, person) }.code shouldBe "permission_missing"
    }

    @Test
    fun `a member is never offered invoice`() {
        val person = contextOf(member(reviewer, "partner"), job(JobKind.FILED))
        machine.actions(JobKind.FILED, person) { true }.map { it.key } shouldBe emptyList()
        val system = contextOf(Caller.system(FIRM), job(JobKind.FILED))
        machine.actions(JobKind.FILED, system) { true }.map { it.key } shouldBe listOf("invoice")
    }

    @Test
    fun `the buttons follow the caller's permissions`() {
        val record = job(JobKind.REVIEW)
        val context = contextOf(member(reviewer, "partner"), record)
        machine.actions(JobKind.REVIEW, context) { it == WorkPermissions.JOB_REVIEW }.map { it.key } shouldBe
            listOf("approve", "sendback", "request-approval")
        machine.actions(JobKind.REVIEW, context) { false } shouldBe emptyList()
    }

    @Test
    fun `the preparer is not offered the review buttons`() {
        val context = contextOf(member(preparer, "partner"), job(JobKind.REVIEW))
        machine.actions(JobKind.REVIEW, context) { true } shouldBe emptyList()
    }

    @Test
    fun `a filed job is locked and so is an invoiced one`() {
        JobKind.ownLock(job(JobKind.FILED))?.reason?.key shouldBe "job_filed"
        JobKind.ownLock(job(JobKind.INVOICED))?.reason?.key shouldBe "job_filed"
    }

    @Test
    fun `a job before filing is not locked`() {
        listOf(JobKind.WAITING, JobKind.IN_PROGRESS, JobKind.REVIEW, JobKind.CLIENT_APPROVAL, JobKind.READY).forEach {
            JobKind.ownLock(job(it)) shouldBe null
        }
    }

    @Test
    fun `the server owns the filing fields and the hold`() {
        JobKind.readOnlyFields.containsAll(setOf(JobKind.NRA_NUMBER, JobKind.FILED_AT, JobKind.BILLING_HOLD, "spentHours")) shouldBe true
        JobKind.assigneeField shouldBe JobKind.PREPARER_ID
        JobKind.initialStatus shouldBe JobKind.WAITING
    }

    @Test
    fun `every status of the pipeline has a tone`() {
        machine.statuses shouldBe
            setOf(
                JobKind.WAITING,
                JobKind.IN_PROGRESS,
                JobKind.REVIEW,
                JobKind.CLIENT_APPROVAL,
                JobKind.READY,
                JobKind.FILED,
                JobKind.INVOICED,
            )
    }
}
