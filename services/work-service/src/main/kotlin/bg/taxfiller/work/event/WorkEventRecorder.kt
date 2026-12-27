package bg.taxfiller.work.event

import bg.taxfiller.messaging.ApprovalAnswered
import bg.taxfiller.messaging.ApprovalRequested
import bg.taxfiller.messaging.CapacityChanged
import bg.taxfiller.messaging.DeadlineAlert
import bg.taxfiller.messaging.DeadlineClosed
import bg.taxfiller.messaging.JobAssigned
import bg.taxfiller.messaging.JobPlanned
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.MeetingChanged
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RequestCompleted
import bg.taxfiller.messaging.RequestSent
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.TimeEntryChanged
import bg.taxfiller.messaging.TimesheetApproved
import bg.taxfiller.messaging.TimesheetSubmitted
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.model.AlertedDeadline
import bg.taxfiller.work.model.WorkEventObserver
import bg.taxfiller.work.service.WorkNotices
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlin.math.abs

/**
 * What a job event names: the job, its client group and its preparer and reviewer (account ids); since AX12 also which
 * member is which, the job's status, its due date and (planned events) its budget in hours (insights-service's read
 * model).
 */
data class JobFacts(
    val firmId: UUID,
    val jobId: UUID,
    val clientId: UUID,
    val memberIds: List<String>,
    val status: String? = null,
    val preparerId: String? = null,
    val reviewerId: String? = null,
    val due: LocalDate? = null,
    val budgetHours: BigDecimal? = null,
    /** AF60: the return's case of a personal return job; only `work.job.status_changed.v1` carries it. */
    val caseId: UUID? = null,
)

/** What `work.time_entry.changed.v1` names: the entry after the change ([deleted] when it was deleted). */
data class TimeEntryFacts(
    val firmId: UUID,
    val timeEntryId: UUID,
    val memberId: String,
    val date: LocalDate,
    val minutes: Int,
    val billable: Boolean,
    val jobId: UUID?,
    val clientId: UUID?,
    val deleted: Boolean,
)

/** What `work.meeting.changed.v1` names: the meeting after the change ([deleted] when it was deleted); never its title or notes. */
data class MeetingFacts(
    val firmId: UUID,
    val meetingId: UUID,
    val clientId: UUID,
    val hostId: String?,
    val start: Instant,
    val end: Instant?,
    val status: String,
    val deleted: Boolean,
)

/** One searchable record for the search feed (AX12): type, id, client group, state code and its label (upserted only). */
data class SearchDocFacts(
    val firmId: UUID,
    val docType: String,
    val docId: UUID,
    val clientId: UUID?,
    val state: String?,
    val label: String?,
)

/** What an event about a request or an approval names: the record, its client group and (AF58, AF60) the return's case. */
data class ClientRecordFacts(
    val firmId: UUID,
    val recordId: UUID,
    val clientId: UUID,
    val caseId: UUID? = null,
)

/**
 * What `work.request.item_changed.v1` names (AF58): the request, its client group, the line and its state before
 * ([from], null for a new line) and after, and why ([reason], `LineChangeReason`). Never a title, a note or a reason text.
 */
data class LineChangeFacts(
    val firmId: UUID,
    val requestId: UUID,
    val clientId: UUID,
    val itemId: UUID,
    val from: String?,
    val to: String,
    val reason: String,
)

/** Payload of `work.request.item_changed.v1` (AF58); declared here until libs/messaging names it. */
data class RequestItemChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val requestId: UUID,
    val clientId: UUID,
    val itemId: UUID,
    val from: String?,
    val to: String,
    val reason: String,
) {
    companion object {
        const val SUBJECT = "work.request.item_changed.v1"
    }
}

/**
 * A `notify.requested` command: whom to notify ([recipientIds], account ids) by [eventKey], with id [refs] only.
 * [recipientAudience] (V27, `member` or `contact`) is the one audience of all the recipients and must be the key's.
 */
data class NotifyCommand(
    val firmId: UUID,
    val eventKey: String,
    val recipientIds: List<String>,
    val refs: Map<String, String>,
    val recipientAudience: String? = null,
)

/**
 * Records work-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and status codes only: never a title, a note or an amount. [actorId] is the member
 * who acted (token `act.sub`, else `sub`), or null when the system did.
 */
interface WorkEventRecorder {
    fun jobStatusChanged(
        actorId: String?,
        job: JobFacts,
        from: String,
        to: String,
    )

    fun jobAssigned(
        actorId: String?,
        job: JobFacts,
        newMembers: List<String>,
    )

    /** `work.job.planned.v1` (AX12): the job was made, or its due date or budget changed. */
    fun jobPlanned(
        actorId: String?,
        job: JobFacts,
    )

    /** `work.time_entry.changed.v1` (AX12): an entry was logged, changed or deleted. */
    fun timeEntryChanged(
        actorId: String?,
        entry: TimeEntryFacts,
    )

    /** `work.meeting.changed.v1`: a meeting was booked, changed, cancelled or deleted. */
    fun meetingChanged(
        actorId: String?,
        meeting: MeetingFacts,
    )

    /** `search.doc.upserted.v1` (AX12): what a record is called, as work shows it unsealed. */
    fun searchDocUpserted(
        actorId: String?,
        doc: SearchDocFacts,
    )

    /** `search.doc.removed.v1`: the record was deleted; the search forgets its label. */
    fun searchDocRemoved(
        actorId: String?,
        doc: SearchDocFacts,
    )

    /** `work.request.sent.v1`: a request was made or reopened. */
    fun requestSent(
        actorId: String?,
        request: ClientRecordFacts,
    )

    /** `work.request.completed.v1`: its last item arrived. */
    fun requestCompleted(
        actorId: String?,
        request: ClientRecordFacts,
    )

    /** `work.approval.requested.v1`: the client is asked to approve [jobId]'s work. */
    fun approvalRequested(
        actorId: String?,
        approval: ClientRecordFacts,
        jobId: UUID,
    )

    /** `work.approval.answered.v1`: [answer] is the approval's new status (`approved`, `query`). */
    fun approvalAnswered(
        actorId: String?,
        approval: ClientRecordFacts,
        answer: String,
    )

    /** `work.request.item_changed.v1` (AF58): a line of a request changed state. */
    fun requestItemChanged(
        actorId: String?,
        change: LineChangeFacts,
    )

    /** The command `notify.requested` (a reminder to a client's portal contacts). */
    fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    )

    /** `work.timesheet.submitted.v1`. */
    fun timesheetSubmitted(
        actorId: String?,
        week: MemberWeek,
    )

    /** `work.timesheet.approved.v1`. */
    fun timesheetApproved(
        actorId: String?,
        week: MemberWeek,
    )

    /** `work.capacity.changed.v1` (AF36): [memberId] null is the firm's default; null [weeklyHours] removes the member's own. */
    fun capacityChanged(
        actorId: String?,
        firmId: UUID,
        memberId: String?,
        weeklyHours: BigDecimal?,
    )

    /** `work.deadline.due_soon.v1` with the days left, or `work.deadline.missed.v1` with the days since, seen from [today]. */
    fun deadlineAlert(
        firmId: UUID,
        deadline: AlertedDeadline,
        today: LocalDate,
    )

    /** `work.deadline.closed.v1`: an alerted deadline that is met, deleted or has another date. */
    fun deadlineClosed(
        firmId: UUID,
        deadline: AlertedDeadline,
    )
}

/** A member's ISO week of time, in a firm; [minutes] is the week's total time when the event names it. */
data class MemberWeek(
    val firmId: UUID,
    val memberId: UUID,
    val week: String,
    val minutes: Int? = null,
)

/**
 * [WorkEventRecorder] through the outbox. Each `work.*` event is also handed to [observer] (automations) with its ids
 * and codes, in the same transaction; commands are not.
 */
class OutboxWorkEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
    private val observer: WorkEventObserver,
) : WorkEventRecorder {
    override fun jobStatusChanged(
        actorId: String?,
        job: JobFacts,
        from: String,
        to: String,
    ) {
        val id = UUID.randomUUID()
        val payload =
            JobStatusChanged(
                id,
                clock.instant(),
                job.firmId,
                actorId,
                job.jobId,
                job.clientId,
                from,
                to,
                job.memberIds,
                job.preparerId,
                job.reviewerId,
                job.due,
            )
        add(id, WorkEvents.JOB_STATUS_CHANGED, payload, caseOf(job.caseId))
    }

    override fun jobAssigned(
        actorId: String?,
        job: JobFacts,
        newMembers: List<String>,
    ) {
        val id = UUID.randomUUID()
        val payload =
            JobAssigned(
                id,
                clock.instant(),
                job.firmId,
                actorId,
                job.jobId,
                job.memberIds,
                job.clientId,
                job.status,
                job.preparerId,
                job.reviewerId,
                job.due,
            )
        add(id, WorkEvents.JOB_ASSIGNED, payload, seen = mapOf(WorkNotices.NEW_MEMBERS to newMembers.joinToString(" ")))
    }

    override fun jobPlanned(
        actorId: String?,
        job: JobFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            JobPlanned(
                id,
                clock.instant(),
                job.firmId,
                actorId,
                job.jobId,
                job.clientId,
                job.status ?: "",
                job.preparerId,
                job.reviewerId,
                job.due,
                job.budgetHours,
            )
        add(id, WorkEvents.JOB_PLANNED, payload)
    }

    override fun timeEntryChanged(
        actorId: String?,
        entry: TimeEntryFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            TimeEntryChanged(
                id,
                clock.instant(),
                entry.firmId,
                actorId,
                entry.timeEntryId,
                entry.memberId,
                entry.date,
                entry.minutes,
                entry.billable,
                entry.jobId,
                entry.clientId,
                entry.deleted,
            )
        add(id, WorkEvents.TIME_ENTRY_CHANGED, payload)
    }

    override fun meetingChanged(
        actorId: String?,
        meeting: MeetingFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            MeetingChanged(
                id,
                clock.instant(),
                meeting.firmId,
                actorId,
                meeting.meetingId,
                meeting.clientId,
                meeting.hostId,
                meeting.start,
                meeting.end,
                meeting.status,
                meeting.deleted,
            )
        add(id, WorkEvents.MEETING_CHANGED, payload)
    }

    override fun searchDocUpserted(
        actorId: String?,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_UPSERTED, actorId, doc)

    override fun searchDocRemoved(
        actorId: String?,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_REMOVED, actorId, doc.copy(label = null))

    private fun searchDoc(
        subject: String,
        actorId: String?,
        doc: SearchDocFacts,
    ) {
        val id = UUID.randomUUID()
        val label = doc.label?.take(MAX_LABEL)
        add(id, subject, SearchDocChanged(id, clock.instant(), doc.firmId, actorId, doc.docType, doc.docId, doc.clientId, doc.state, label))
    }

    override fun requestSent(
        actorId: String?,
        request: ClientRecordFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = RequestSent(id, clock.instant(), request.firmId, actorId, request.recordId, request.clientId)
        add(id, WorkEvents.REQUEST_SENT, payload, caseOf(request.caseId))
    }

    override fun requestCompleted(
        actorId: String?,
        request: ClientRecordFacts,
    ) {
        val id = UUID.randomUUID()
        val payload = RequestCompleted(id, clock.instant(), request.firmId, actorId, request.recordId, request.clientId)
        add(id, WorkEvents.REQUEST_COMPLETED, payload)
    }

    override fun approvalRequested(
        actorId: String?,
        approval: ClientRecordFacts,
        jobId: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = ApprovalRequested(id, clock.instant(), approval.firmId, actorId, approval.recordId, approval.clientId, jobId)
        add(id, WorkEvents.APPROVAL_REQUESTED, payload, caseOf(approval.caseId))
    }

    override fun approvalAnswered(
        actorId: String?,
        approval: ClientRecordFacts,
        answer: String,
    ) {
        val id = UUID.randomUUID()
        val payload = ApprovalAnswered(id, clock.instant(), approval.firmId, actorId, approval.recordId, approval.clientId, answer)
        add(id, WorkEvents.APPROVAL_ANSWERED, payload, caseOf(approval.caseId))
    }

    override fun requestItemChanged(
        actorId: String?,
        change: LineChangeFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            RequestItemChanged(
                id,
                clock.instant(),
                change.firmId,
                actorId,
                change.requestId,
                change.clientId,
                change.itemId,
                change.from,
                change.to,
                change.reason,
            )
        add(id, RequestItemChanged.SUBJECT, payload)
    }

    override fun notifyRequested(
        actorId: String?,
        command: NotifyCommand,
    ) {
        val id = UUID.randomUUID()
        val payload =
            NotifyRequested(
                id,
                clock.instant(),
                command.firmId,
                actorId,
                command.eventKey,
                command.recipientIds,
                command.refs,
                command.recipientAudience,
            )
        add(id, NotifyContract.REQUESTED, payload)
    }

    override fun timesheetSubmitted(
        actorId: String?,
        week: MemberWeek,
    ) {
        val id = UUID.randomUUID()
        add(
            id,
            WorkEvents.TIMESHEET_SUBMITTED,
            TimesheetSubmitted(id, clock.instant(), week.firmId, actorId, week.memberId, week.week, week.minutes),
        )
    }

    override fun timesheetApproved(
        actorId: String?,
        week: MemberWeek,
    ) {
        val id = UUID.randomUUID()
        add(
            id,
            WorkEvents.TIMESHEET_APPROVED,
            TimesheetApproved(id, clock.instant(), week.firmId, actorId, week.memberId, week.week, week.minutes),
        )
    }

    override fun capacityChanged(
        actorId: String?,
        firmId: UUID,
        memberId: String?,
        weeklyHours: BigDecimal?,
    ) {
        val id = UUID.randomUUID()
        add(id, WorkEvents.CAPACITY_CHANGED, CapacityChanged(id, clock.instant(), firmId, actorId, memberId, weeklyHours))
    }

    override fun deadlineAlert(
        firmId: UUID,
        deadline: AlertedDeadline,
        today: LocalDate,
    ) {
        val id = UUID.randomUUID()
        val left = ChronoUnit.DAYS.between(today, deadline.due).toInt()
        val subject = if (left < 0) WorkEvents.DEADLINE_MISSED else WorkEvents.DEADLINE_DUE_SOON
        val payload = DeadlineAlert(id, clock.instant(), firmId, null, deadline.id, abs(left), deadline.jobId, deadline.clientId)
        add(id, subject, payload)
    }

    override fun deadlineClosed(
        firmId: UUID,
        deadline: AlertedDeadline,
    ) {
        val id = UUID.randomUUID()
        val payload = DeadlineClosed(id, clock.instant(), firmId, null, deadline.id, deadline.jobId, deadline.clientId)
        add(id, WorkEvents.DEADLINE_CLOSED, payload)
    }

    /** The optional `caseId` (AF58, AF60) of an event whose payload class predates it; nothing when there is none. */
    private fun caseOf(caseId: UUID?): Map<String, String> = caseId?.let { mapOf(CASE_ID to it.toString()) }.orEmpty()

    /** Writes the event with [extra] fields, and hands its facts to the observer together with [seen], which the event does not carry. */
    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
        extra: Map<String, String> = emptyMap(),
        seen: Map<String, String> = emptyMap(),
    ) {
        val tree = json.valueToTree<JsonNode>(payload)
        extra.forEach { (key, value) -> (tree as ObjectNode).put(key, value) }
        outbox.add(id, subject, json.writeValueAsString(tree), clock.instant())
        if (!subject.startsWith(EVENT_PREFIX) || !subject.endsWith(VERSION_SUFFIX)) return
        val facts =
            tree
                .properties()
                .filter { (name, value) -> value.isValueNode && !value.isNull && name !in ENVELOPE }
                .associate { (name, value) -> name to value.asText() }
        observer.observed(UUID.fromString(tree.path(FIRM_ID).asText()), keyOf(subject), facts + seen)
    }

    private companion object {
        const val MAX_LABEL = 200
        const val EVENT_PREFIX = "work."
        const val VERSION_SUFFIX = ".v1"
        const val FIRM_ID = "firmId"
        const val CASE_ID = "caseId"
        val ENVELOPE = setOf("eventId", "occurredAt", FIRM_ID, "schemaVersion")

        /** `work.job.status_changed.v1` → `job.status_changed`. */
        fun keyOf(subject: String): String = subject.removePrefix(EVENT_PREFIX).removeSuffix(VERSION_SUFFIX)
    }
}
