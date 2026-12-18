package bg.taxfiller.work.unit

import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordChangedException
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.entity.ChecklistRow
import bg.taxfiller.work.model.ChecklistStep
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredChecklist
import bg.taxfiller.work.repository.ChecklistStore
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordRulesRegistry
import bg.taxfiller.work.service.RecordViews
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** The checklist of a job: who ticked what and when, the lock of a filed job, `If-Match` and the history line. */
class ChecklistServiceTest {
    private class MemoryChecklists : ChecklistStore {
        var row: ChecklistRow? = null
        var saves = 0

        override fun find(
            firmId: java.util.UUID,
            jobId: java.util.UUID,
        ) = row

        override fun findForUpdate(
            firmId: java.util.UUID,
            jobId: java.util.UUID,
        ) = row

        override fun save(row: ChecklistRow) {
            this.row = row
            saves++
        }
    }

    private val store = MockStore()
    private val checklists = MemoryChecklists()
    private val later = Instant.parse("2027-03-02T10:00:00Z")
    private val core =
        RecordCore(
            store.store,
            inlineTransactions(),
            RecordRulesRegistry(emptyList()),
            mock(RecordViews::class.java),
            Clock.fixed(later, ZoneOffset.UTC),
        )
    private val service = ChecklistService(core, checklists)
    private val me = member("11111111-1111-1111-1111-111111111111", "accountant")
    private val job = aRecord(JobKind.IN_PROGRESS, """{"title":"x"}""")

    init {
        store.has(RecordTables.JOB, job)
    }

    private fun stored(
        vararg steps: ChecklistStep,
        version: Int = 1,
    ) {
        checklists.row = store.rows.toRow(StoredChecklist(job.id, job.firmId, version, steps.toList(), NOW))
    }

    private fun current(): List<ChecklistStep> = store.rows.toModel(checklists.row!!).steps

    @Test
    fun `a job with no checklist reads as an empty one at version 1`() {
        val view = service.get(me, job.id)
        view.checklist.steps shouldBe emptyList()
        view.checklist.version shouldBe 1
        view.lock shouldBe null
    }

    @Test
    fun `an unknown job is not found`() {
        shouldThrow<NotFoundException> { service.get(me, java.util.UUID.randomUUID()) }
    }

    @Test
    fun `a step ticked now records who and when`() {
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("Collect IDs", true)))
        current() shouldBe listOf(ChecklistStep("Collect IDs", true, me.sub, later))
    }

    @Test
    fun `a step that stays ticked keeps its first tick`() {
        val first = ChecklistStep("Collect IDs", true, "someone-else", NOW)
        stored(first)
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("Collect IDs", true), ChecklistStep("File", false)))
        current() shouldBe listOf(first, ChecklistStep("File", false))
    }

    @Test
    fun `unticking clears who and when`() {
        stored(ChecklistStep("Collect IDs", true, "someone-else", NOW))
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("Collect IDs", false, "forged", NOW)))
        current() shouldBe listOf(ChecklistStep("Collect IDs", false))
    }

    @Test
    fun `a client's ticks cannot be forged in the request`() {
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("A", true, "forged", NOW)))
        current().single().doneBy shouldBe me.sub
    }

    @Test
    fun `two steps with the same text are ticked one at a time`() {
        val first = ChecklistStep("Call", true, "someone-else", NOW)
        stored(first, ChecklistStep("Call", false))
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("Call", true), ChecklistStep("Call", true)))
        current() shouldBe listOf(first, ChecklistStep("Call", true, me.sub, later))
    }

    @Test
    fun `a save raises the version and writes a history line of the field name only`() {
        service.save(me, job.id, "\"1\"", listOf(ChecklistStep("Secret client detail", false)))
        store.rows.toModel(checklists.row!!).version shouldBe 2
        val ref: ArgumentCaptor<RecordRef> = ArgumentCaptor.forClass(RecordRef::class.java)
        val line: ArgumentCaptor<HistoryLine> = ArgumentCaptor.forClass(HistoryLine::class.java)
        verify(store.activity).add(ref.captureK(), line.captureK())
        ref.value shouldBe RecordRef(job.firmId, "job", job.id)
        line.value.changes shouldBe listOf("checklist")
        line.value.toString().contains("Secret client detail") shouldBe false
    }

    @Test
    fun `a save that changes nothing writes nothing`() {
        stored(ChecklistStep("A", false))
        val view = service.save(me, job.id, "\"1\"", listOf(ChecklistStep("A", false)))
        view.checklist.version shouldBe 1
        checklists.saves shouldBe 0
        verify(store.activity, never()).add(anyK(), anyK())
    }

    @Test
    fun `a save with an old version is refused`() {
        stored(ChecklistStep("A", false), version = 4)
        shouldThrow<RecordChangedException> { service.save(me, job.id, "\"3\"", emptyList()) }
    }

    @Test
    fun `a save without If-Match is refused`() {
        shouldThrow<bg.taxfiller.records.PreconditionRequiredException> { service.save(me, job.id, null, emptyList()) }
    }

    @Test
    fun `a filed job's checklist is locked`() {
        val filed = aRecord(JobKind.FILED, "{}")
        store.has(RecordTables.JOB, filed)
        shouldThrow<RecordLockedException> {
            service.save(me, filed.id, "\"1\"", listOf(ChecklistStep("A", false)))
        }.extensions["lockReason"] shouldBe
            "job_filed"
        service
            .get(me, filed.id)
            .lock
            ?.reason
            ?.key shouldBe "job_filed"
    }

    @Test
    fun `appended steps come after the existing ones, not ticked, without repeats`() {
        stored(ChecklistStep("A", true, "x", NOW))
        service.append(me, job.id, listOf("A", "B", "B", "C")) shouldBe 2
        current().map { it.text to it.done } shouldBe listOf("A" to true, "B" to false, "C" to false)
    }

    @Test
    fun `appending only known steps adds nothing and writes nothing`() {
        stored(ChecklistStep("A", false))
        service.append(me, job.id, listOf("A")) shouldBe 0
        checklists.saves shouldBe 0
    }

    @Test
    fun `appending to a filed job is locked`() {
        val filed = aRecord(JobKind.INVOICED, "{}")
        store.has(RecordTables.JOB, filed)
        shouldThrow<RecordLockedException> { service.append(me, filed.id, listOf("A")) }
    }
}
