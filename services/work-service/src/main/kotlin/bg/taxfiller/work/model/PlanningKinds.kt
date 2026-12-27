package bg.taxfiller.work.model

import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * Deadline (demo `LIFE.deadline`): upcoming → met (`met`), upcoming → missed (`miss`), and either back to upcoming
 * (`reopen`). Its date and rule come from a tax-engine rule pack (`/deadlines/generate`) or from a member; this service
 * never computes a date.
 */
object DeadlineKind : RecordKind {
    const val UPCOMING = "upcoming"
    const val MET = "met"
    const val MISSED = "missed"

    const val GENERATED = "generated"

    /** TX30 (server): the date of the act, when it is a day off and `due` is the working day after it. */
    const val STATUTORY_DUE = "statutoryDue"

    /** TX14 (server): the registration whose date it is. */
    const val REGISTRATION_ID = "registrationId"

    override val type = "deadline"
    override val table = RecordTables.DEADLINE
    override val initialStatus = UPCOMING
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields =
        setOf(GENERATED, STATUTORY_DUE, REGISTRATION_ID, PenaltyRisk.MAX, PenaltyRisk.CURRENCY, PenaltyRisk.REF, PenaltyRisk.VERIFY)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(UPCOMING to Tone.INFO, MET to Tone.SUCCESS, MISSED to Tone.DANGER),
            listOf(
                Transition("met", setOf(UPCOMING), MET, WorkPermissions.JOB_WRITE),
                Transition("miss", setOf(UPCOMING), MISSED, WorkPermissions.JOB_WRITE),
                Transition("reopen", setOf(MET, MISSED), UPCOMING, WorkPermissions.JOB_WRITE),
            ),
        )
}

/**
 * Time entry: minutes a member spent on a day, of a job, a task, a client or the firm. It has no moves of its own: its
 * status follows its week's timesheet (open, submitted, approved), and a submitted or approved week locks it
 * (`timesheet_submitted`). `week` is the ISO week of `date`, set by the server.
 */
object TimeEntryKind : RecordKind {
    const val OPEN = "open"
    const val SUBMITTED = "submitted"
    const val APPROVED = "approved"

    const val MEMBER_ID = "memberId"
    const val WEEK = "week"
    const val DATE = "date"
    const val MINUTES = "minutes"
    const val BILLABLE = "billable"
    const val JOB_ID = "jobId"
    const val TASK_ID = "taskId"

    /** How an entry was made (AF24): `manual` (by hand) or `timer`; set by the server, never by a client. */
    const val SOURCE = "source"
    const val SOURCE_TIMER = "timer"
    const val SOURCE_MANUAL = "manual"

    override val type = "time_entry"
    override val table = RecordTables.TIME_ENTRY
    override val initialStatus = OPEN
    override val writePermission = WorkPermissions.TIME_SUBMIT
    override val readOnlyFields = setOf(WEEK, SOURCE)

    private val tones = mapOf(OPEN to Tone.NEUTRAL, SUBMITTED to Tone.INFO, APPROVED to Tone.SUCCESS)

    override val machine = StateMachine<TransitionContext>(type, tones, emptyList())

    /** The entry takes its week's status when the timesheet moves: the service's own moves. */
    val follows =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("submit", setOf(OPEN), SUBMITTED, WorkPermissions.TIME_SUBMIT, automatic = "timesheet.submitted"),
                Transition("approve", setOf(SUBMITTED), APPROVED, WorkPermissions.TIME_APPROVE, automatic = "timesheet.approved"),
                Transition("sendback", setOf(SUBMITTED), OPEN, WorkPermissions.TIME_APPROVE, automatic = "timesheet.sent_back"),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(follows)

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status != OPEN) RecordLock(LockReason.TIMESHEET_SUBMITTED, record.updatedAt) else null
}

/**
 * Weekly timesheet of one member (demo `time`): open → submitted (`submit`, the member's own week only) → approved
 * (`approve`, `time.approve`, never by the member: `reviewer_must_differ`); a submitted week is sent back to open
 * (`sendback`, `time.approve`, `input.comment` kept as the history note). A submitted or approved week is locked
 * (`timesheet_submitted`): its entries no longer change, while the week itself is still approved or sent back. One
 * per member and ISO week, made on first read or with its first entry; never edited or deleted.
 */
object TimesheetKind : RecordKind {
    const val OPEN = "open"
    const val SUBMITTED = "submitted"
    const val APPROVED = "approved"

    const val MEMBER_ID = "memberId"
    const val WEEK = "week"
    const val SUBMITTED_AT = "submittedAt"
    const val APPROVED_BY = "approvedBy"
    const val COMMENT = "comment"

    override val type = "timesheet"
    override val table = RecordTables.TIMESHEET
    override val initialStatus = OPEN
    override val writePermission = WorkPermissions.TIME_SUBMIT
    override val editable = false
    override val deletable = false
    override val movesWhenLocked = true

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(OPEN to Tone.NEUTRAL, SUBMITTED to Tone.INFO, APPROVED to Tone.SUCCESS),
            listOf(
                Transition("submit", setOf(OPEN), SUBMITTED, WorkPermissions.TIME_SUBMIT, guard = ::ownWeek),
                Transition("approve", setOf(SUBMITTED), APPROVED, WorkPermissions.TIME_APPROVE, guard = ::notOwnWeek),
                Transition("sendback", setOf(SUBMITTED), OPEN, WorkPermissions.TIME_APPROVE, listOf(COMMENT)),
            ),
        )

    override fun clientOf(record: StoredRecord): UUID? = null

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status != OPEN) RecordLock(LockReason.TIMESHEET_SUBMITTED, record.updatedAt) else null

    /** Only the member submits their own week. */
    private fun ownWeek(context: TransitionContext): String? =
        if (memberOf(context) == context.caller.sub) null else WorkDenyReasons.PERMISSION_MISSING

    /** An approver never approves their own week. */
    private fun notOwnWeek(context: TransitionContext): String? =
        if (memberOf(context) == context.caller.sub) WorkDenyReasons.REVIEWER_MUST_DIFFER else null

    private fun memberOf(context: TransitionContext): String =
        context.record.data
            .path(MEMBER_ID)
            .asText("")
}

/**
 * Automation rule (demo `AUTO`): on or off. While on, the trigger event (with its conditions, after `afterDays`) makes
 * the service issue the rule's command; never a direct call. Firm-wide, managed with `automation.manage`.
 */
object AutomationKind : RecordKind {
    const val ON = "on"
    const val OFF = "off"

    override val type = "automation"
    override val table = RecordTables.AUTOMATION
    override val initialStatus = ON
    override val writePermission = WorkPermissions.AUTOMATION_MANAGE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(ON to Tone.SUCCESS, OFF to Tone.NEUTRAL),
            listOf(
                Transition("pause", setOf(ON), OFF, WorkPermissions.AUTOMATION_MANAGE),
                Transition("resume", setOf(OFF), ON, WorkPermissions.AUTOMATION_MANAGE),
            ),
        )

    override fun clientOf(record: StoredRecord): UUID? = null
}
