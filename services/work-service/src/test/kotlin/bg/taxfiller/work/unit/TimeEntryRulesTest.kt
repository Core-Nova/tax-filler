package bg.taxfiller.work.unit

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.event.TimeEntryFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.PlanningReader
import bg.taxfiller.work.repository.TimesheetStore
import bg.taxfiller.work.service.BudgetAlerts
import bg.taxfiller.work.service.Draft
import bg.taxfiller.work.service.FirmPermissions
import bg.taxfiller.work.service.JobTime
import bg.taxfiller.work.service.TimeEntryHooks
import bg.taxfiller.work.service.TimeEntryPorts
import bg.taxfiller.work.service.TimeEntryRules
import bg.taxfiller.work.service.TimesheetBook
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.math.BigDecimal
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

/** Time entries (AF24): whose time, which client group, the ISO week, locked weeks, the job's hours and the event. */
class TimeEntryRulesTest {
    private class MemoryTimesheets : TimesheetStore {
        val rows = mutableMapOf<Pair<String, String>, RecordRow>()

        override fun find(
            firmId: UUID,
            memberId: String,
            week: String,
            forUpdate: Boolean,
        ) = rows[memberId to week]

        override fun insertIfAbsent(row: RecordRow): Boolean {
            val data = Json.mapper.readTree(row.data)
            return rows.putIfAbsent(data.path("memberId").asText() to data.path("week").asText(), row) == null
        }
    }

    private val store = MockStore()
    private val sheets = MemoryTimesheets()
    private val clock = Clock.fixed(NOW, ZoneOffset.UTC)
    private val book = TimesheetBook(store.store, sheets, Json.mapper, clock)
    private val planning = mock(PlanningReader::class.java)
    private val alerts = mock(BudgetAlerts::class.java)
    private val events = mock(WorkEventRecorder::class.java)
    private val permissions = mock(FirmPermissions::class.java)
    private val jobTime = JobTime(store.store, planning, clock, alerts)
    private val ports = TimeEntryPorts(permissions, store.store, book, jobTime, events)
    private val rules = TimeEntryRules(allowingClients(), ports)
    private val me = UUID.randomUUID().toString()
    private val caller = member(me, "accountant")
    private val client = UUID.randomUUID()

    private fun draft(
        data: String,
        before: StoredRecord? = null,
    ) = Draft(caller, UUID.randomUUID(), before, Json.obj(data))

    private fun entry(extra: String = "") = """{"memberId":"$me","date":"2027-03-01","minutes":90,"clientId":"$client"$extra}"""

    @Test
    fun `the week of an entry is the ISO week of its date`() {
        rules.prepare(draft(entry())).path("week").asText() shouldBe "2027-W09"
        rules.prepare(draft(entry().replace("2027-03-01", "2027-01-01"))).path("week").asText() shouldBe "2026-W53"
    }

    @Test
    fun `an entry is billable and manual unless it says otherwise`() {
        val data = rules.prepare(draft(entry()))
        data.path("billable").asBoolean() shouldBe true
        data.path("source").asText() shouldBe "manual"
        val set = rules.prepare(draft(entry(""","billable":false,"source":"timer"""")))
        set.path("billable").asBoolean() shouldBe false
        set.path("source").asText() shouldBe "timer"
    }

    @Test
    fun `the billable default comes from the service of the job`() {
        val job = aRecord(JobKind.IN_PROGRESS, """{"serviceKey":"payroll"}""", clientId = client)
        store.has(RecordTables.JOB, job)
        val hooks =
            object : TimeEntryHooks by TimeEntryHooks.None {
                override fun billableDefault(
                    firmId: UUID,
                    serviceKey: String?,
                ) = serviceKey != "payroll"
            }
        val withHooks = TimeEntryRules(allowingClients(), ports, hooks)
        withHooks.prepare(draft(entry(""","jobId":"${job.id}""""))).path("billable").asBoolean() shouldBe false
        withHooks.prepare(draft(entry())).path("billable").asBoolean() shouldBe true
        withHooks.prepare(draft(entry(""","jobId":"${job.id}","billable":true"""))).path("billable").asBoolean() shouldBe true
    }

    @Test
    fun `a member's own time needs no extra permission`() {
        rules.prepare(draft(entry()))
        verify(permissions, never()).require(anyK(), anyK())
    }

    @Test
    fun `another member's time needs time approve`() {
        val other = UUID.randomUUID().toString()
        doThrow(ForbiddenException("permission_missing")).`when`(permissions).require(caller, "time.approve")
        shouldThrow<ForbiddenException> { rules.prepare(draft(entry().replace(me, other))) }.code shouldBe "permission_missing"
    }

    @Test
    fun `the member of an entry never changes`() {
        val before = aRecord("open", entry())
        shouldThrow<ValidationFailedException> { rules.prepare(draft(entry().replace(me, UUID.randomUUID().toString()), before)) }
            .problems() shouldBe listOf("memberId" to "immutable")
    }

    @Test
    fun `the client group of a job is the entry's client group`() {
        val job = aRecord(JobKind.IN_PROGRESS, "{}", clientId = client)
        store.has(RecordTables.JOB, job)
        val data = rules.prepare(draft(entry().replace(""","clientId":"$client"""", "").dropLast(1) + ""","jobId":"${job.id}"}"""))
        data.path("clientId").asText() shouldBe client.toString()
    }

    @Test
    fun `an entry naming another client than its job's is refused`() {
        val job = aRecord(JobKind.IN_PROGRESS, "{}", clientId = UUID.randomUUID())
        store.has(RecordTables.JOB, job)
        shouldThrow<ValidationFailedException> { rules.prepare(draft(entry(""","jobId":"${job.id}""""))) }
            .problems() shouldBe listOf("clientId" to "not_job_client")
    }

    @Test
    fun `a job that does not exist is not found on jobId`() {
        shouldThrow<ValidationFailedException> { rules.prepare(draft(entry(""","jobId":"${UUID.randomUUID()}""""))) }
            .problems() shouldBe listOf("jobId" to "not_found")
    }

    @Test
    fun `a task gives the entry its client group`() {
        val task = aRecord("open", "{}", clientId = client)
        store.has(RecordTables.TASK, task)
        val body = """{"memberId":"$me","date":"2027-03-01","minutes":30,"taskId":"${task.id}"}"""
        rules.prepare(draft(body)).path("clientId").asText() shouldBe client.toString()
    }

    @Test
    fun `an entry with no job, task or client belongs to the firm`() {
        val data = rules.prepare(draft("""{"memberId":"$me","date":"2027-03-01","minutes":30}"""))
        data.has("clientId") shouldBe false
    }

    @Test
    fun `a submitted week takes no new entry`() {
        book.ensure(caller, me, "2027-W09")
        val sheet = sheets.rows.getValue(me to "2027-W09")
        sheets.rows[me to "2027-W09"] = sheet.copy(status = TimesheetKind.SUBMITTED)
        shouldThrow<RecordLockedException> { rules.prepare(draft(entry())) }.extensions["lockReason"] shouldBe "timesheet_submitted"
        rules.prepare(draft(entry().replace("2027-03-01", "2027-03-08")))
    }

    @Test
    fun `the first entry of a week makes its timesheet open and empty`() {
        val after = aRecord("open", entry().dropLast(1) + ""","week":"2027-W09"}""")
        rules.saved(RecordChange(caller, null, after))
        val row = sheets.rows.getValue(me to "2027-W09")
        row.status shouldBe TimesheetKind.OPEN
        verify(store.activity).add(anyK(), anyK())
    }

    @Test
    fun `a second entry in the same week makes no second timesheet`() {
        book.ensure(caller, me, "2027-W09")
        book.ensure(caller, me, "2027-W09")
        sheets.rows.size shouldBe 1
        val line: ArgumentCaptor<HistoryLine> = ArgumentCaptor.forClass(HistoryLine::class.java)
        verify(store.activity).add(anyK(), line.captureK())
        line.value.kind shouldBe HistoryKind.CREATED
    }

    @Test
    fun `a change announces the entry with minutes and billable but no description`() {
        val after = aRecord("open", entry(""","week":"2027-W09","description":"private note","billable":false"""))
        rules.saved(RecordChange(caller, null, after))
        val facts: ArgumentCaptor<TimeEntryFacts> = ArgumentCaptor.forClass(TimeEntryFacts::class.java)
        verify(events).timeEntryChanged(anyK(), facts.captureK())
        facts.value.minutes shouldBe 90
        facts.value.billable shouldBe false
        facts.value.deleted shouldBe false
        facts.value.memberId shouldBe me
        facts.value.toString().contains("private note") shouldBe false
    }

    @Test
    fun `a delete is announced as deleted`() {
        val before = aRecord("open", entry(""","week":"2027-W09""""))
        rules.saved(RecordChange(caller, before, null))
        val facts: ArgumentCaptor<TimeEntryFacts> = ArgumentCaptor.forClass(TimeEntryFacts::class.java)
        verify(events).timeEntryChanged(anyK(), facts.captureK())
        facts.value.deleted shouldBe true
    }

    @Test
    fun `the hours of a job are the minutes in hours with two decimals`() {
        val job = aRecord(JobKind.IN_PROGRESS, """{"budgetHours":10}""", clientId = client)
        store.has(RecordTables.JOB, job)
        `when`(planning.minutesOfJob(job.firmId, job.id)).thenReturn(100)
        jobTime.recount(caller, job.id)
        val row: ArgumentCaptor<RecordRow> = ArgumentCaptor.forClass(RecordRow::class.java)
        verify(store.writer).update(anyK(), row.captureK())
        val saved = store.rows.toModel(row.value)
        saved.data.path("spentHours").decimalValue() shouldBe BigDecimal("1.67")
        saved.version shouldBe 2
        verify(alerts).check(caller, job, BigDecimal("1.67"))
    }

    @Test
    fun `an unchanged sum writes nothing and a first zero is not stored`() {
        val job = aRecord(JobKind.IN_PROGRESS, """{"spentHours":1.50}""", clientId = client)
        store.has(RecordTables.JOB, job)
        `when`(planning.minutesOfJob(job.firmId, job.id)).thenReturn(90)
        jobTime.recount(caller, job.id)
        val fresh = aRecord(JobKind.IN_PROGRESS, "{}", clientId = client)
        store.has(RecordTables.JOB, fresh)
        jobTime.recount(caller, fresh.id)
        verify(store.writer, never()).update(anyK(), anyK())
    }

    @Test
    fun `a sum that fell writes the job but raises no alert`() {
        val job = aRecord(JobKind.IN_PROGRESS, """{"spentHours":2.00}""", clientId = client)
        store.has(RecordTables.JOB, job)
        `when`(planning.minutesOfJob(job.firmId, job.id)).thenReturn(60)
        jobTime.recount(caller, job.id)
        verify(store.writer).update(anyK(), anyK())
        verify(alerts, never()).check(anyK(), anyK(), anyK())
    }

    @Test
    fun `a filed job keeps the hours it had`() {
        val job = aRecord(JobKind.FILED, """{"spentHours":2.00}""", clientId = client)
        store.has(RecordTables.JOB, job)
        `when`(planning.minutesOfJob(job.firmId, job.id)).thenReturn(600)
        jobTime.recount(caller, job.id)
        verify(store.writer, never()).update(anyK(), anyK())
    }

    @Test
    fun `an entry saved with a job recounts that job only once`() {
        val job = aRecord(JobKind.IN_PROGRESS, "{}", clientId = client)
        store.has(RecordTables.JOB, job)
        `when`(planning.minutesOfJob(job.firmId, job.id)).thenReturn(30)
        val before = aRecord("open", entry(""","week":"2027-W09","jobId":"${job.id}""""))
        val after = before.copy(version = 2)
        rules.saved(RecordChange(caller, before, after))
        verify(planning).minutesOfJob(job.firmId, job.id)
        TimeEntryKind.type shouldBe "time_entry"
    }
}
