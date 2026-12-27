package bg.taxfiller.work.model

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * One work record type: where it is stored, its state machine, who may change it. A new type (slices B and C) is a new
 * implementation registered in [RecordKinds], never a new branch in the services.
 */
interface RecordKind {
    /** The record `type` on the wire, in history lines and in `@Requires` (`job`, `task`). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** Fields the server fills; ignored when a client sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /** The field naming the member who works on it, when the system may give it to whoever covers them (AF05). */
    val assigneeField: String? get() = null

    /** Whether the contract lets a member edit it (`PATCH`); a booking slot is only made and deleted. */
    val editable: Boolean get() = true

    /** Whether the contract lets a member delete it; NRA letters stay in the register. */
    val deletable: Boolean get() = true

    /**
     * Whether its moves go on while [ownLock] holds: a submitted timesheet is locked (its entries no longer change) but
     * is still approved or sent back.
     */
    val movesWhenLocked: Boolean get() = false

    /** The client group [record] belongs to, as the decision function sees it, or null for firm-wide work. */
    fun clientOf(record: StoredRecord): UUID? = record.clientId

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null

    /**
     * Moves the service makes outside `/transitions` (a client's answer, items received, a slot booked, a week's status
     * followed): the logic that makes them asks these machines, and `GET /v1/record-kinds` serves them with [machine]'s.
     */
    val otherMoves: List<StateMachine<TransitionContext>> get() = emptyList()

    /** The lifecycle `GET /v1/record-kinds` serves (AF52): [machine] and [otherMoves], never a copy. */
    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)

    companion object {
        /** The account of the member who was away when the system gave the record to their cover (AF05); server-owned. */
        const val COVERED_FOR = "coveredFor"
    }
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val JOB = "job"
    const val TASK = "task"
    const val REQUEST = "doc_request"
    const val MEETING = "meeting"
    const val SLOT = "slot"
    const val NRA_LETTER = "nra_letter"
    const val APPROVAL = "approval"
    const val DEADLINE = "deadline"
    const val TIME_ENTRY = "time_entry"
    const val TIMESHEET = "timesheet"
    const val AUTOMATION = "automation"
    const val JOB_TEMPLATE = "job_template"
    const val REGISTRATION = "registration"
    val ALL =
        setOf(
            JOB,
            TASK,
            REQUEST,
            MEETING,
            SLOT,
            NRA_LETTER,
            APPROVAL,
            DEADLINE,
            TIME_ENTRY,
            TIMESHEET,
            AUTOMATION,
            JOB_TEMPLATE,
            REGISTRATION,
        )
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object WorkPermissions {
    const val JOB_READ = "job.read"
    const val JOB_WRITE = "job.write"
    const val JOB_REVIEW = "job.review"
    const val JOB_FILE = "job.file"
    const val MEETING_WRITE = "meeting.write"
    const val PORTAL_APPROVE = "portal.approve"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
    const val TIME_SUBMIT = "time.submit"
    const val TIME_APPROVE = "time.approve"
    const val AUTOMATION_MANAGE = "automation.manage"
    const val REPORT_READ = "report.read"
    const val FIRM_MANAGE = "firm.manage"
}

/** The workflow deny reasons of this service's guards (catalogue `denyReasons`). */
object WorkDenyReasons {
    /** The reviewer of a job is never its preparer: not as the named reviewer, not as the one who approves. */
    const val REVIEWER_MUST_DIFFER = "reviewer_must_differ"

    /** The caller's role holds the permission, but not for this record (submitting another member's week). */
    const val PERMISSION_MISSING = "permission_missing"

    /** AF33 (flag `firm.filer_check`): the member holds no valid filing power of attorney for the job's entity. */
    const val FILER_NOT_AUTHORISED = "filer_not_authorised"
}

/**
 * Job (demo `LIFE.job`): waiting → in_progress → review → (client_approval) → ready_to_file → filed → invoiced. The
 * reviewer is never the preparer (`reviewer_must_differ`): `toreview` refuses a named reviewer who prepared it and
 * makes the sender the preparer of a job without one; `approve`, `sendback` and `request-approval` refuse the
 * preparer. Asking the client is the reviewer's decision, so
 * the client never sees unreviewed work: `request-approval` opens a client approval record (slice B), and the client's
 * approval moves the job on to ready_to_file. `file` asks for the NRA entry number and time and locks the job
 * (`job_filed`): a filed or invoiced job never changes or moves again here; billing-service's
 * `billing.firm_invoice.issued.v1` moves a filed job its invoice bills to `invoiced` (`invoice`, the system only, AX10).
 * `reopen` takes a job ready to file back to review.
 */
object JobKind : RecordKind {
    const val WAITING = "waiting"
    const val IN_PROGRESS = "in_progress"
    const val REVIEW = "review"
    const val CLIENT_APPROVAL = "client_approval"
    const val READY = "ready_to_file"
    const val FILED = "filed"
    const val INVOICED = "invoiced"

    const val PREPARER_ID = "preparerId"
    const val REVIEWER_ID = "reviewerId"
    const val COMMENT = "comment"
    const val NRA_NUMBER = "nraNumber"
    const val FILED_AT = "filedAt"
    const val INVOICE = "invoice"

    /** Set by the system on a job created while an overdue invoice holds its client group's new work (AX10). */
    const val BILLING_HOLD = "billingHold"

    /** AF59 (system): the return's case of a personal return job, and why it may not start yet (`aml`). */
    const val CASE_ID = "caseId"
    const val HOLDS = "holds"
    const val HOLD_AML = "aml"

    /** TX04 (system): the job template it was made from; its document list is sent with one command. */
    const val TEMPLATE_ID = "templateId"

    /** AF60: the system's move when filing sends the return to the client (`case.awaiting_approval`). */
    const val AWAIT_CLIENT = "await-client"

    override val type = "job"
    override val table = RecordTables.JOB
    override val initialStatus = WAITING
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields =
        setOf("spentHours", "documents", NRA_NUMBER, FILED_AT, BILLING_HOLD, RecordKind.COVERED_FOR, CASE_ID, HOLDS, TEMPLATE_ID)
    override val assigneeField = PREPARER_ID

    private val tones =
        mapOf(
            WAITING to Tone.WARNING,
            IN_PROGRESS to Tone.INFO,
            REVIEW to Tone.INFO,
            CLIENT_APPROVAL to Tone.WARNING,
            READY to Tone.INFO,
            FILED to Tone.SUCCESS,
            INVOICED to Tone.SUCCESS,
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("start", setOf(WAITING), IN_PROGRESS, WorkPermissions.JOB_WRITE),
                Transition("wait", setOf(IN_PROGRESS), WAITING, WorkPermissions.JOB_WRITE),
                Transition("toreview", setOf(IN_PROGRESS), REVIEW, WorkPermissions.JOB_WRITE, listOf(REVIEWER_ID), ::namedReviewerDiffers),
                Transition("approve", setOf(REVIEW, CLIENT_APPROVAL), READY, WorkPermissions.JOB_REVIEW, guard = ::callerIsNotPreparer),
                Transition(
                    "sendback",
                    setOf(REVIEW, CLIENT_APPROVAL),
                    IN_PROGRESS,
                    WorkPermissions.JOB_REVIEW,
                    listOf(COMMENT),
                    ::callerIsNotPreparer,
                ),
                Transition(
                    "request-approval",
                    setOf(REVIEW),
                    CLIENT_APPROVAL,
                    WorkPermissions.JOB_REVIEW,
                    guard = ::callerIsNotPreparer,
                ),
                Transition("file", setOf(READY), FILED, WorkPermissions.JOB_FILE, listOf(NRA_NUMBER, FILED_AT)),
                Transition("reopen", setOf(READY), REVIEW, WorkPermissions.JOB_FILE),
                Transition(INVOICE, setOf(FILED), INVOICED, WorkPermissions.JOB_FILE, automatic = BillingEvents.FIRM_INVOICE_ISSUED),
                Transition(
                    AWAIT_CLIENT,
                    setOf(WAITING, IN_PROGRESS),
                    CLIENT_APPROVAL,
                    WorkPermissions.JOB_REVIEW,
                    automatic = CaseEvents.AWAITING_APPROVAL,
                ),
            ),
            isSystem = { it.caller.principal == null },
        )

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status == FILED || record.status == INVOICED) RecordLock(LockReason.JOB_FILED, record.updatedAt) else null

    /** The reviewer the move names (input, else the job's) is not the job's preparer: the sender when none is named. */
    private fun namedReviewerDiffers(context: TransitionContext): String? {
        val preparer =
            context.record.data
                .path(PREPARER_ID)
                .asText("")
                .ifEmpty { context.caller.sub }
        val reviewer =
            (context.input[REVIEWER_ID] as? String) ?: context.record.data
                .path(REVIEWER_ID)
                .asText("")
        return if (reviewer == preparer) WorkDenyReasons.REVIEWER_MUST_DIFFER else null
    }

    /** Whoever approves, sends back or asks the client is not the job's preparer, unless they are alone in the firm. */
    private fun callerIsNotPreparer(context: TransitionContext): String? = context.refuseAuthor(PREPARER_ID)
}

/** Task (demo `LIFE.task`): open → in_progress → done, cancelled on the side; done and cancelled reopen. */
object TaskKind : RecordKind {
    const val OPEN = "open"
    const val IN_PROGRESS = "in_progress"
    const val DONE = "done"
    const val CANCELLED = "cancelled"

    const val ASSIGNEE_ID = "assigneeId"

    /** The record a task was made from (`conversation:triage-item:{id}`); set by the service from `work.create_task`. */
    const val SOURCE_REF = "sourceRef"

    override val type = "task"
    override val table = RecordTables.TASK
    override val initialStatus = OPEN
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields = setOf(SOURCE_REF, RecordKind.COVERED_FOR)
    override val assigneeField = ASSIGNEE_ID

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(OPEN to Tone.NEUTRAL, IN_PROGRESS to Tone.INFO, DONE to Tone.SUCCESS, CANCELLED to Tone.NEUTRAL),
            listOf(
                Transition("start", setOf(OPEN), IN_PROGRESS, WorkPermissions.JOB_WRITE),
                Transition("done", setOf(OPEN, IN_PROGRESS), DONE, WorkPermissions.JOB_WRITE),
                Transition("back", setOf(IN_PROGRESS), OPEN, WorkPermissions.JOB_WRITE),
                Transition("cancel", setOf(OPEN, IN_PROGRESS), CANCELLED, WorkPermissions.JOB_WRITE),
                Transition("reopen", setOf(DONE, CANCELLED), OPEN, WorkPermissions.JOB_WRITE),
            ),
        )
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    fun of(type: String): RecordKind? = byType[type]

    /** Every kind in registration order (the record kinds endpoint, AF52). */
    val all: List<RecordKind> = kinds

    companion object {
        val ALL =
            RecordKinds(
                listOf(
                    JobKind,
                    TaskKind,
                    RequestKind,
                    MeetingKind,
                    SlotKind,
                    NraLetterKind,
                    ApprovalKind,
                    DeadlineKind,
                    TimeEntryKind,
                    TimesheetKind,
                    AutomationKind,
                    JobTemplateKind,
                    RegistrationKind,
                ),
            )
    }
}
