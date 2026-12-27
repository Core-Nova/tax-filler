package bg.taxfiller.work.unit

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.Transition
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.event.JobFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.BillingHolds
import bg.taxfiller.work.repository.ChecklistStore
import bg.taxfiller.work.service.ApprovalLinks
import bg.taxfiller.work.service.Draft
import bg.taxfiller.work.service.FilerCheck
import bg.taxfiller.work.service.JobDependants
import bg.taxfiller.work.service.JobRules
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.util.UUID

/** Jobs: references, who may change what in which status, the fee currency, one job per engagement and period, and the follow-ups of a change. */
class JobRulesTest {
    private val store = MockStore()
    private val checklists = mock(ChecklistStore::class.java)
    private val approvals = mock(ApprovalLinks::class.java)
    private val holds = mock(BillingHolds::class.java)
    private val events = mock(WorkEventRecorder::class.java)
    private val currencies = CurrencyCalendar(mapOf(2020 to "BGN", 2026 to "EUR"))
    private val rules = JobRules(allowingClients(), JobDependants(store.store, checklists, approvals, holds), events, currencies)
    private val client = UUID.randomUUID()
    private val preparer = UUID.randomUUID().toString()
    private val reviewer = UUID.randomUUID().toString()
    private val caller = member(preparer, "accountant")

    private fun draft(
        data: String,
        before: bg.taxfiller.work.model.StoredRecord? = null,
        id: UUID = before?.id ?: UUID.randomUUID(),
    ) = Draft(caller, id, before, Json.obj(data))

    private fun jobData(extra: String = "") = """{"clientId":"$client","entityId":"e1","title":"VAT 2027-01"$extra}"""

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    @Test
    fun `a job needs a client group`() {
        problem { rules.prepare(draft("""{"title":"x"}""")) } shouldBe listOf("clientId" to "required")
    }

    @Test
    fun `a client group the caller may not see is not found on clientId`() {
        val denied =
            JobRules(denyingClients(DenyReason.NOT_FOUND), JobDependants(store.store, checklists, approvals, holds), events, currencies)
        problem { denied.prepare(draft(jobData())) } shouldBe listOf("clientId" to "not_found")
    }

    @Test
    fun `a client group the caller may see but not write is forbidden`() {
        val denied =
            JobRules(
                denyingClients(DenyReason.PERMISSION_MISSING),
                JobDependants(store.store, checklists, approvals, holds),
                events,
                currencies,
            )
        shouldThrow<ForbiddenException> { denied.prepare(draft(jobData())) }.code shouldBe "permission_missing"
    }

    @Test
    fun `the client group of a job never changes`() {
        val before = aRecord(JobKind.WAITING, jobData(), clientId = UUID.randomUUID())
        problem { rules.prepare(draft(jobData(), before)) } shouldBe listOf("clientId" to "immutable")
    }

    @Test
    fun `the entity of a job never changes`() {
        val before = aRecord(JobKind.WAITING, jobData(), clientId = client)
        problem { rules.prepare(draft("""{"clientId":"$client","entityId":"other"}""", before)) } shouldBe listOf("entityId" to "immutable")
    }

    @Test
    fun `the reviewer is never the preparer`() {
        val data = jobData(""","preparerId":"$preparer","reviewerId":"$preparer"""")
        shouldThrow<ForbiddenException> { rules.prepare(draft(data)) }.code shouldBe "reviewer_must_differ"
    }

    @Test
    fun `a preparer with another reviewer is fine`() {
        rules.prepare(draft(jobData(""","preparerId":"$preparer","reviewerId":"$reviewer""""))).path("preparerId").asText() shouldBe
            preparer
    }

    @Test
    fun `the preparer is fixed from review on`() {
        val before = aRecord(JobKind.REVIEW, jobData(""","preparerId":"$preparer""""), clientId = client)
        problem { rules.prepare(draft(jobData(""","preparerId":"$reviewer""""), before)) } shouldBe listOf("preparerId" to "immutable")
    }

    @Test
    fun `the preparer may change while the job is waiting or in progress`() {
        listOf(JobKind.WAITING, JobKind.IN_PROGRESS).forEach {
            val before = aRecord(it, jobData(""","preparerId":"$preparer""""), clientId = client)
            rules.prepare(draft(jobData(""","preparerId":"$reviewer""""), before)).path("preparerId").asText() shouldBe reviewer
        }
    }

    @Test
    fun `a fee is in the currency of the year of its period`() {
        val wrong = jobData(""","period":"2027-01","fee":{"amount":"100.00","currency":"BGN"}""")
        problem { rules.prepare(draft(wrong)) } shouldBe listOf("fee.currency" to "wrong_currency")
        rules.prepare(draft(jobData(""","period":"2027-01","fee":{"amount":"100.00","currency":"EUR"}""")))
        rules.prepare(draft(jobData(""","period":"2024-Q1","fee":{"amount":"100.00","currency":"BGN"}""")))
    }

    @Test
    fun `a fee on a job with no period is not checked`() {
        rules.prepare(draft(jobData(""","fee":{"amount":"100.00","currency":"USD"}""")))
    }

    @Test
    fun `a money budget follows the same currency rule and must be above zero`() {
        val wrong = jobData(""","period":"2027","budgetAmount":{"amount":"50.00","currency":"BGN"}""")
        problem { rules.prepare(draft(wrong)) } shouldBe listOf("budgetAmount.currency" to "wrong_currency")
        val zero = jobData(""","period":"2027","budgetAmount":{"amount":"0.00","currency":"EUR"}""")
        problem { rules.prepare(draft(zero)) } shouldBe listOf("budgetAmount.amount" to "invalid")
        val negative = jobData(""","period":"2027","budgetAmount":{"amount":"-1","currency":"EUR"}""")
        problem { rules.prepare(draft(negative)) } shouldBe listOf("budgetAmount.amount" to "invalid")
        rules.prepare(draft(jobData(""","period":"2027","budgetAmount":{"amount":"0.01","currency":"EUR"}""")))
    }

    @Test
    fun `an engagement has one job per period`() {
        val engagement = UUID.randomUUID()
        val taken = aRecord(JobKind.WAITING, jobData(""","engagementId":"$engagement","period":"2027-01""""), clientId = client)
        `when`(
            store.reader.withField(RecordTables.JOB, caller.firmId, "engagementId", engagement.toString()),
        ).thenReturn(listOf(store.rows.toRow(taken)))
        val data = jobData(""","engagementId":"$engagement","period":"2027-01"""")
        shouldThrow<DuplicateRecordException> { rules.prepare(draft(data)) }
        rules.prepare(draft(jobData(""","engagementId":"$engagement","period":"2027-02"""")))
    }

    @Test
    fun `a job does not clash with itself when edited`() {
        val engagement = UUID.randomUUID()
        val own = aRecord(JobKind.WAITING, jobData(""","engagementId":"$engagement","period":"2027-01""""), clientId = client)
        `when`(
            store.reader.withField(RecordTables.JOB, caller.firmId, "engagementId", engagement.toString()),
        ).thenReturn(listOf(store.rows.toRow(own)))
        rules.prepare(draft(jobData(""","engagementId":"$engagement","period":"2027-01""""), own))
    }

    @Test
    fun `a new job of a client group on billing hold is marked`() {
        `when`(holds.held(caller.firmId, client)).thenReturn(true)
        rules.prepare(draft(jobData())).path(JobKind.BILLING_HOLD).asBoolean() shouldBe true
    }

    @Test
    fun `a job of a client group with no hold is not marked and an edit never marks`() {
        rules.prepare(draft(jobData())).has(JobKind.BILLING_HOLD) shouldBe false
        `when`(holds.held(caller.firmId, client)).thenReturn(true)
        val before = aRecord(JobKind.WAITING, jobData(), clientId = client)
        rules.prepare(draft(jobData(), before)).has(JobKind.BILLING_HOLD) shouldBe false
    }

    @Test
    fun `a job with tasks, requests, approvals or time entries is not deleted`() {
        val job = aRecord(JobKind.WAITING, jobData(), clientId = client)
        rules.deleteBlocker(job) shouldBe null
        mapOf(
            RecordTables.TASK to "has_tasks",
            RecordTables.REQUEST to "has_requests",
            RecordTables.APPROVAL to "has_approvals",
            RecordTables.TIME_ENTRY to "has_time_entries",
        ).forEach { (table, reason) ->
            val blocked = MockStore()
            `when`(blocked.reader.withField(table, job.firmId, "jobId", job.id.toString())).thenReturn(listOf(store.rows.toRow(job)))
            JobRules(
                allowingClients(),
                JobDependants(blocked.store, checklists, approvals, holds),
                events,
                currencies,
            ).deleteBlocker(job) shouldBe
                reason
        }
    }

    private fun move(
        status: String,
        to: String,
        input: Map<String, Any?>,
        data: String = """{"preparerId":"$preparer"}""",
    ): Pair<com.fasterxml.jackson.databind.node.ObjectNode, Transition<TransitionContext>> {
        val context = contextOf(caller, aRecord(status, data), input)
        val transition = JobKind.machine.move(status, to, context)
        return rules.moving(context, transition) to transition
    }

    @Test
    fun `to review names the reviewer in the input`() {
        move(JobKind.IN_PROGRESS, JobKind.REVIEW, mapOf("reviewerId" to reviewer)).first.path("reviewerId").asText() shouldBe reviewer
    }

    @Test
    fun `to review makes the sender the preparer of a job without one`() {
        val data = move(JobKind.IN_PROGRESS, JobKind.REVIEW, mapOf("reviewerId" to reviewer), data = "{}").first
        data.path("preparerId").asText() shouldBe caller.sub
    }

    @Test
    fun `to review keeps a named preparer`() {
        move(JobKind.IN_PROGRESS, JobKind.REVIEW, mapOf("reviewerId" to reviewer)).first.path("preparerId").asText() shouldBe preparer
    }

    @Test
    fun `a reviewer that is not an id is invalid`() {
        val context = contextOf(caller, aRecord(JobKind.IN_PROGRESS, """{"preparerId":"$preparer"}"""), mapOf("reviewerId" to 42))
        val transition = JobKind.machine.targetOf(JobKind.IN_PROGRESS, "toreview")
        transition shouldBe JobKind.REVIEW
        val move = Transition<TransitionContext>("toreview", setOf(JobKind.IN_PROGRESS), JobKind.REVIEW, "job.write")
        problem { rules.moving(context, move) } shouldBe listOf("input.reviewerId" to "invalid")
    }

    @Test
    fun `filing stores the NRA number and the time as an instant`() {
        val input = mapOf("nraNumber" to " 2027-123456 ", "filedAt" to "2027-04-30T10:15:00+03:00")
        val data = move(JobKind.READY, JobKind.FILED, input).first
        data.path("nraNumber").asText() shouldBe "2027-123456"
        data.path("filedAt").asText() shouldBe "2027-04-30T07:15:00Z"
    }

    @Test
    fun `with the filer check on, filing a job of an entity needs a member the register lists`() {
        val entity = UUID.randomUUID()
        val filers = FilerCheck({ _, _, _ -> true }, { _, _ -> setOf(reviewer) })
        val dependants = JobDependants(store.store, checklists, approvals, holds, filers = filers)
        val checked = JobRules(allowingClients(), dependants, events, currencies)
        val input = mapOf("nraNumber" to "2027-1", "filedAt" to "2027-04-30T10:15:00Z")
        val record = aRecord(JobKind.READY, """{"preparerId":"$preparer","entityId":"$entity"}""")
        val transition = JobKind.machine.move(JobKind.READY, JobKind.FILED, contextOf(caller, record, input))
        shouldThrow<ForbiddenException> { checked.moving(contextOf(caller, record, input), transition) }.code shouldBe
            "filer_not_authorised"
        checked.moving(contextOf(member(reviewer, "accountant"), record, input), transition).path("nraNumber").asText() shouldBe "2027-1"
    }

    @Test
    fun `filing needs both fields`() {
        problem { move(JobKind.READY, JobKind.FILED, mapOf("filedAt" to "2027-04-30T10:15:00Z")) } shouldBe
            listOf("input.nraNumber" to "required")
        problem { move(JobKind.READY, JobKind.FILED, mapOf("nraNumber" to "  ", "filedAt" to "2027-04-30T10:15:00Z")) } shouldBe
            listOf("input.nraNumber" to "required")
        problem { move(JobKind.READY, JobKind.FILED, mapOf("nraNumber" to "1")) } shouldBe listOf("input.filedAt" to "required")
    }

    @Test
    fun `the NRA number is at most 60 characters and the time must parse`() {
        problem { move(JobKind.READY, JobKind.FILED, mapOf("nraNumber" to "9".repeat(61), "filedAt" to "2027-04-30T10:15:00Z")) } shouldBe
            listOf("input.nraNumber" to "too_long")
        problem { move(JobKind.READY, JobKind.FILED, mapOf("nraNumber" to "1", "filedAt" to "yesterday")) } shouldBe
            listOf("input.filedAt" to "invalid")
    }

    @Test
    fun `a send back comment is trimmed and kept as the history note`() {
        val context =
            contextOf(
                member(reviewer, "partner"),
                aRecord(JobKind.REVIEW, """{"preparerId":"$preparer"}"""),
                mapOf(
                    "comment" to "  more detail please  ",
                ),
            )
        val transition = JobKind.machine.move(JobKind.REVIEW, JobKind.IN_PROGRESS, context)
        rules.moveNote(context, transition) shouldBe "more detail please"
    }

    @Test
    fun `a send back comment is at most 500 characters and must be text`() {
        val record = aRecord(JobKind.REVIEW, """{"preparerId":"$preparer"}""")
        val long = contextOf(member(reviewer, "partner"), record, mapOf("comment" to "c".repeat(501)))
        val transition = JobKind.machine.move(JobKind.REVIEW, JobKind.IN_PROGRESS, long)
        problem { rules.moveNote(long, transition) } shouldBe listOf("input.comment" to "too_long")
        val number = contextOf(member(reviewer, "partner"), record, mapOf("comment" to 5))
        problem { rules.moveNote(number, transition) } shouldBe listOf("input.comment" to "invalid")
        rules.moveNote(contextOf(member(reviewer, "partner"), record, mapOf("comment" to "   ")), transition) shouldBe null
    }

    @Test
    fun `the only member approving their own job leaves the note no second reviewer`() {
        val record = aRecord(JobKind.REVIEW, """{"preparerId":"$preparer"}""")
        val context = contextOf(caller, record, sole = true)
        val transition = JobKind.machine.move(JobKind.REVIEW, JobKind.READY, context)
        rules.moveNote(context, transition) shouldBe "no_second_reviewer"
        val other = contextOf(member(reviewer, "partner"), record)
        rules.moveNote(other, JobKind.machine.move(JobKind.REVIEW, JobKind.READY, other)) shouldBe null
    }

    private fun created(
        data: String = jobData(""","preparerId":"$preparer","reviewerId":"$reviewer","due":"2027-02-15","budgetHours":10"""),
    ) = aRecord(JobKind.WAITING, data, clientId = client)

    @Test
    fun `a new job gets an empty checklist and announces itself as planned`() {
        val job = created()
        rules.saved(RecordChange(caller, null, job))
        val row: ArgumentCaptor<bg.taxfiller.work.entity.ChecklistRow> =
            ArgumentCaptor.forClass(
                bg.taxfiller.work.entity.ChecklistRow::class.java,
            )
        verify(checklists).save(row.captureK())
        row.value.jobId shouldBe job.id
        row.value.version shouldBe 1
        row.value.items shouldBe "[]"
        verify(events).jobPlanned(anyK(), anyK())
        verify(events).jobAssigned(anyK(), anyK(), anyK())
    }

    @Test
    fun `a new job with nobody on it announces no assignment`() {
        rules.saved(RecordChange(caller, null, created(jobData())))
        verify(events, never()).jobAssigned(anyK(), anyK(), anyK())
        verify(events).jobPlanned(anyK(), anyK())
    }

    @Test
    fun `a status change is announced with the old and the new status`() {
        val before = created()
        val after = before.copy(status = JobKind.IN_PROGRESS, version = 2)
        rules.saved(RecordChange(caller, before, after))
        val from: ArgumentCaptor<String> = ArgumentCaptor.forClass(String::class.java)
        val to: ArgumentCaptor<String> = ArgumentCaptor.forClass(String::class.java)
        val facts: ArgumentCaptor<JobFacts> = ArgumentCaptor.forClass(JobFacts::class.java)
        verify(events).jobStatusChanged(anyK(), facts.captureK(), from.captureK(), to.captureK())
        from.value shouldBe JobKind.WAITING
        to.value shouldBe JobKind.IN_PROGRESS
        facts.value.memberIds shouldBe listOf(preparer, reviewer)
        facts.value.budgetHours?.toPlainString() shouldBe "10"
        verify(checklists, never()).save(anyK())
        verify(events, never()).jobPlanned(anyK(), anyK())
    }

    @Test
    fun `moving to client approval opens an approval unless one waits`() {
        val before = created().copy(status = JobKind.REVIEW)
        val after = before.copy(status = JobKind.CLIENT_APPROVAL, version = 2)
        rules.saved(RecordChange(caller, before, after))
        verify(approvals).openFor(caller, after)
        val waiting = mock(ApprovalLinks::class.java)
        `when`(waiting.waiting(after.firmId, after.id)).thenReturn(true)
        JobRules(allowingClients(), JobDependants(store.store, checklists, waiting, holds), events, currencies)
            .saved(RecordChange(caller, before, after))
        verify(waiting, never()).openFor(anyK(), anyK())
    }

    @Test
    fun `a changed due date or budget announces the plan and a changed preparer the assignment`() {
        val before = created()
        val due = before.copy(version = 2, data = before.data.deepCopy().put("due", "2027-03-01"))
        rules.saved(RecordChange(caller, before, due))
        verify(events).jobPlanned(anyK(), anyK())
        verify(events, never()).jobAssigned(anyK(), anyK(), anyK())
        val moved = before.copy(version = 2, data = before.data.deepCopy().put("preparerId", UUID.randomUUID().toString()))
        rules.saved(RecordChange(caller, before, moved))
        verify(events).jobAssigned(anyK(), anyK(), anyK())
    }

    @Test
    fun `an edit of the title announces nothing`() {
        val before = created()
        rules.saved(RecordChange(caller, before, before.copy(version = 2, data = before.data.deepCopy().put("title", "Other"))))
        verify(events, never()).jobPlanned(anyK(), anyK())
        verify(events, never()).jobAssigned(anyK(), anyK(), anyK())
        verify(events, never()).jobStatusChanged(anyK(), anyK(), anyK(), anyK())
    }

    @Test
    fun `a delete announces nothing`() {
        rules.saved(RecordChange(caller, created(), null))
        verify(events, never()).jobPlanned(anyK(), anyK())
    }
}
