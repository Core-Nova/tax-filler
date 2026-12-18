package bg.taxfiller.work.unit

import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.event.MemberWeek
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.PlanningReader
import bg.taxfiller.work.service.TimesheetRules
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

/** Weekly timesheets: what a move stores, how the week's entries follow it and which events go out. */
class TimesheetRulesTest {
    private val store = MockStore()
    private val planning = mock(PlanningReader::class.java)
    private val events = mock(WorkEventRecorder::class.java)
    private val rules = TimesheetRules(store.store, planning, events, Clock.fixed(NOW, ZoneOffset.UTC))
    private val memberId = UUID.randomUUID()
    private val approver = member(UUID.randomUUID().toString(), "partner")

    private fun sheet(
        status: String,
        extra: String = "",
    ) = aRecord(status, """{"memberId":"$memberId","week":"2027-W09"$extra}""", clientId = null)

    private fun move(
        status: String,
        to: String,
        record: bg.taxfiller.work.model.StoredRecord = sheet(status),
        caller: bg.taxfiller.work.model.Caller = approver,
        input: Map<String, Any?> = emptyMap(),
    ): com.fasterxml.jackson.databind.node.ObjectNode {
        val context = contextOf(caller, record, input)
        return rules.moving(context, TimesheetKind.machine.move(status, to, context))
    }

    @Test
    fun `a timesheet belongs to no client group`() {
        rules.clientIdOf(
            bg.taxfiller.work.service
                .Draft(approver, UUID.randomUUID(), null, Json.obj("""{"clientId":"${UUID.randomUUID()}"}""")),
        ) shouldBe
            null
    }

    @Test
    fun `submitting stores the moment of submission`() {
        val owner = member(memberId.toString(), "accountant")
        move("open", "submitted", caller = owner).path("submittedAt").asText() shouldBe NOW.toString()
    }

    @Test
    fun `approving stores who approved`() {
        move("submitted", "approved").path("approvedBy").asText() shouldBe approver.sub
    }

    @Test
    fun `sending back clears the submission and the approval`() {
        val record = sheet("submitted", ""","submittedAt":"2027-03-05T10:00:00Z","approvedBy":"x"""")
        val data = move("submitted", "open", record)
        data.has("submittedAt") shouldBe false
        data.has("approvedBy") shouldBe false
    }

    @Test
    fun `a send back comment is kept as the note and may be 500 characters`() {
        val context = contextOf(approver, sheet("submitted"), mapOf("comment" to " missing Friday "))
        val transition = TimesheetKind.machine.move("submitted", "open", context)
        rules.moveNote(context, transition) shouldBe "missing Friday"
        val long = contextOf(approver, sheet("submitted"), mapOf("comment" to "c".repeat(501)))
        shouldThrow<ValidationFailedException> { rules.moving(long, transition) }.problems() shouldBe listOf("input.comment" to "too_long")
    }

    private fun entryRow(
        status: String,
        minutes: Int,
    ): RecordRow = store.rows.toRow(aRecord(status, """{"memberId":"$memberId","date":"2027-03-01","minutes":$minutes}"""))

    private fun savedMove(
        from: String,
        to: String,
    ): List<RowUpdate> {
        val rows = listOf(entryRow(from, 60), entryRow(from, 90))
        `when`(planning.entriesOfWeek(FIRM, memberId.toString(), "2027-W09")).thenReturn(rows)
        rules.saved(RecordChange(approver, sheet(from), sheet(to).copy(version = 2)))
        val updated: ArgumentCaptor<RecordRow> = ArgumentCaptor.forClass(RecordRow::class.java)
        verify(store.writer, org.mockito.Mockito.times(rows.size)).update(anyK(), updated.captureK())
        return updated.allValues.map { RowUpdate(it.status, it.version) }
    }

    private data class RowUpdate(
        val status: String,
        val version: Int,
    )

    @Test
    fun `a submitted week takes its entries to submitted with a new version each`() {
        savedMove("open", "submitted") shouldBe listOf(RowUpdate("submitted", 2), RowUpdate("submitted", 2))
    }

    @Test
    fun `an entry that already has the status is left alone`() {
        val rows = listOf(entryRow("submitted", 60))
        `when`(planning.entriesOfWeek(FIRM, memberId.toString(), "2027-W09")).thenReturn(rows)
        rules.saved(RecordChange(approver, sheet("open"), sheet("submitted").copy(version = 2)))
        verify(store.writer, never()).update(anyK(), anyK())
    }

    @Test
    fun `every followed entry gets a transition history line`() {
        savedMove("open", "submitted")
        val line: ArgumentCaptor<HistoryLine> = ArgumentCaptor.forClass(HistoryLine::class.java)
        verify(store.activity, org.mockito.Mockito.times(2)).add(anyK(), line.captureK())
        line.allValues.forEach {
            it.kind shouldBe HistoryKind.TRANSITION
            it.from shouldBe "open"
            it.to shouldBe "submitted"
        }
    }

    @Test
    fun `submitting announces the week with its total minutes`() {
        savedMove("open", "submitted")
        val week: ArgumentCaptor<MemberWeek> = ArgumentCaptor.forClass(MemberWeek::class.java)
        verify(events).timesheetSubmitted(anyK(), week.captureK())
        week.value shouldBe MemberWeek(FIRM, memberId, "2027-W09", 150)
        verify(events, never()).timesheetApproved(anyK(), anyK())
    }

    @Test
    fun `approving announces the approval and sending back announces nothing`() {
        savedMove("submitted", "approved")
        verify(events).timesheetApproved(anyK(), anyK())
        val back = mock(WorkEventRecorder::class.java)
        TimesheetRules(store.store, planning, back, Clock.fixed(NOW, ZoneOffset.UTC))
            .saved(RecordChange(approver, sheet("submitted"), sheet("open").copy(version = 3)))
        verify(back, never()).timesheetSubmitted(anyK(), anyK())
        verify(back, never()).timesheetApproved(anyK(), anyK())
    }

    @Test
    fun `a save with no status change does nothing`() {
        rules.saved(RecordChange(approver, sheet("open"), sheet("open").copy(version = 2)))
        verify(planning, never()).entriesOfWeek(anyK(), anyK(), anyK())
    }

    @Test
    fun `a creation does nothing`() {
        rules.saved(RecordChange(approver, null, sheet("open")))
        verify(events, never()).timesheetSubmitted(anyK(), anyK())
        TimeEntryKind.type shouldBe "time_entry"
    }
}
