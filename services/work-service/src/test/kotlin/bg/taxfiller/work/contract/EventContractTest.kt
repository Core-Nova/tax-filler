package bg.taxfiller.work.contract

import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.event.ClientRecordFacts
import bg.taxfiller.work.event.JobFacts
import bg.taxfiller.work.event.LineChangeFacts
import bg.taxfiller.work.event.MeetingFacts
import bg.taxfiller.work.event.MemberWeek
import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.OutboxWorkEventRecorder
import bg.taxfiller.work.event.RequestItemChanged
import bg.taxfiller.work.event.SearchDocFacts
import bg.taxfiller.work.event.TimeEntryFacts
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event work-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<com.fasterxml.jackson.databind.ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxWorkEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC)) { _, _, _ -> }

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()
    private val job =
        JobFacts(
            firm,
            id(),
            id(),
            listOf(id().toString()),
            status = "in_progress",
            preparerId = id().toString(),
            reviewerId = id().toString(),
            due = LocalDate.of(2027, 5, 31),
            budgetHours = BigDecimal("12.5"),
        )
    private val record = ClientRecordFacts(firm, id(), id())

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the job events match the catalogue`() {
        recorder.jobStatusChanged(actor, job, "in_progress", "in_review")
        recorder.jobStatusChanged(null, job.copy(status = null, preparerId = null, reviewerId = null, due = null), "new", "in_progress")
        recorder.jobAssigned(actor, job, listOf(id().toString()))
        recorder.jobPlanned(actor, job)
        recorder.jobPlanned(null, job.copy(due = null, budgetHours = null))
        assertAllValid(WorkEvents.JOB_STATUS_CHANGED, WorkEvents.JOB_ASSIGNED, WorkEvents.JOB_PLANNED)
    }

    @Test
    fun `the request and approval events match the catalogue`() {
        recorder.requestSent(actor, record)
        recorder.requestCompleted(actor, record)
        recorder.approvalRequested(actor, record, id())
        recorder.approvalAnswered(actor, record, "approved")
        recorder.approvalAnswered(null, record, "query")
        assertAllValid(
            WorkEvents.REQUEST_SENT,
            WorkEvents.REQUEST_COMPLETED,
            WorkEvents.APPROVAL_REQUESTED,
            WorkEvents.APPROVAL_ANSWERED,
        )
    }

    @Test
    fun `the return's events match the catalogue (AF58, AF60)`() {
        val case = id()
        recorder.requestSent(null, record.copy(caseId = case))
        recorder.approvalRequested(null, record.copy(caseId = case), id())
        recorder.approvalAnswered(actor, record.copy(caseId = case), "approved")
        recorder.jobStatusChanged(actor, job.copy(caseId = case), "ready_to_file", "filed")
        val line = LineChangeFacts(firm, id(), id(), id(), null, "needed", "sync")
        recorder.requestItemChanged(null, line)
        recorder.requestItemChanged(actor, line.copy(from = "sent", to = "rejected", reason = "firm"))
        sent.filter { it.first != RequestItemChanged.SUBJECT }.forEach { it.second shouldContain case.toString() }
        assertAllValid(
            RequestItemChanged.SUBJECT,
            WorkEvents.REQUEST_SENT,
            WorkEvents.APPROVAL_REQUESTED,
            WorkEvents.APPROVAL_ANSWERED,
            WorkEvents.JOB_STATUS_CHANGED,
        )
    }

    @Test
    fun `the time, capacity and meeting events match the catalogue`() {
        val entry = TimeEntryFacts(firm, id(), id().toString(), LocalDate.of(2027, 1, 8), 90, true, id(), id(), false)
        recorder.timeEntryChanged(actor, entry)
        recorder.timeEntryChanged(actor, entry.copy(jobId = null, clientId = null, deleted = true))
        val week = MemberWeek(firm, id(), "2027-W02", 2400)
        recorder.timesheetSubmitted(actor, week)
        recorder.timesheetApproved(actor, week)
        recorder.capacityChanged(actor, firm, id().toString(), BigDecimal("32.5"))
        recorder.capacityChanged(null, firm, null, null)
        val meeting = MeetingFacts(firm, id(), id(), id().toString(), now, now.plusSeconds(3600), "booked", false)
        recorder.meetingChanged(actor, meeting)
        recorder.meetingChanged(actor, meeting.copy(hostId = null, end = null, status = "cancelled", deleted = true))
        assertAllValid(
            WorkEvents.TIME_ENTRY_CHANGED,
            WorkEvents.TIMESHEET_SUBMITTED,
            WorkEvents.TIMESHEET_APPROVED,
            WorkEvents.CAPACITY_CHANGED,
            WorkEvents.MEETING_CHANGED,
        )
    }

    @Test
    fun `the search feed and the notify command match the catalogue`() {
        val doc = SearchDocFacts(firm, "job", id(), id(), "open", "Annual return")
        recorder.searchDocUpserted(actor, doc)
        recorder.searchDocUpserted(actor, doc.copy(clientId = null, state = null, label = null))
        recorder.searchDocRemoved(actor, doc)
        recorder.notifyRequested(
            actor,
            NotifyCommand(
                firm,
                "work.request.reminder",
                listOf(id().toString()),
                mapOf(
                    "requestId" to id().toString(),
                ),
                "contact",
            ),
        )
        json.readTree(sent.single { it.first == "notify.requested" }.second)["recipientAudience"].asText() shouldBe "contact"
        assertAllValid(SearchEvents.DOC_UPSERTED, SearchEvents.DOC_REMOVED, "notify.requested")
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("work.request.sent.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("work.nothing", "{}").single() shouldBe "work.nothing is not a channel of the catalogue"
    }
}
