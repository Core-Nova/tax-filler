package bg.taxfiller.accounting.model.month

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition

/** What a move of a month is decided on. */
data class MonthMove(
    val caller: Caller,
    val status: String,
    val checkedBy: String?,
    val approvalRequired: Boolean,
    /** Whether the caller is the firm's only active member: only then may they approve what they checked. */
    val soleMember: () -> Boolean,
) {
    /** Whether the person who checked is the one who acts: an approval nobody else in the firm could give. */
    val alone: Boolean get() = checkedBy == caller.sub
}

/** The permissions the moves of one kind of month need. */
data class MonthPermissions(
    val write: String,
    val close: String,
)

/**
 * The life of a month the firm works on for a client: `open` (its records change), `checked` (complete, nothing blocks
 * filing), `approved` (by a second person), `closed` (kept as a snapshot), `filed`. Reopening needs a reason and keeps
 * every snapshot. VAT months, payroll months and a company's tax years are machines of this one shape.
 */
object MonthStatus {
    const val OPEN = "open"
    const val CHECKED = "checked"
    const val APPROVED = "approved"
    const val CLOSED = "closed"
    const val FILED = "filed"

    const val CHECK = "check"
    const val APPROVE = "approve"
    const val CLOSE = "close"
    const val FILE = "file"
    const val REOPEN = "reopen"

    const val REASON = "reason"
    const val INCOMING_NUMBER = "incomingNumber"
    const val FILED_ON = "filedOn"

    /** The statuses of a month that was closed: its snapshot speaks for it. */
    val DONE = setOf(CLOSED, FILED)

    /** The machine of record type [type]; [closeInputs] are the fields closing may ask for, [files] whether it is filed after. */
    fun machine(
        type: String,
        permissions: MonthPermissions,
        closeInputs: List<String> = emptyList(),
        files: Boolean = true,
    ): StateMachine<MonthMove> =
        StateMachine(
            type,
            listOfNotNull(
                OPEN to Tone.INFO,
                CHECKED to Tone.WARNING,
                APPROVED to Tone.WARNING,
                CLOSED to Tone.SUCCESS,
                (FILED to Tone.SUCCESS).takeIf { files },
            ).toMap(),
            listOfNotNull(
                Transition(CHECK, setOf(OPEN), CHECKED, permissions.write),
                Transition("back_to_open", setOf(CHECKED, APPROVED), OPEN, permissions.write),
                Transition(APPROVE, setOf(CHECKED), APPROVED, permissions.close, guard = ::reviewerRefused),
                Transition(CLOSE, setOf(CHECKED, APPROVED), CLOSED, permissions.close, closeInputs, guard = ::closeRefused),
                Transition<MonthMove>(FILE, setOf(CLOSED), FILED, permissions.close, listOf(INCOMING_NUMBER, FILED_ON)).takeIf { files },
                Transition(REOPEN, if (files) DONE else setOf(CLOSED), OPEN, permissions.close, listOf(REASON)),
            ),
        )

    /** Why a month in [status] does not change now ([checked] or [closed]), or null while it is open. */
    fun lockOf(
        status: String,
        steps: MonthSteps,
        checked: LockReason,
        closed: LockReason,
    ): RecordLock? =
        when (status) {
            OPEN -> null
            CHECKED, APPROVED -> RecordLock(checked, steps.checked?.at)
            else -> RecordLock(closed, steps.closed?.at)
        }

    private fun reviewerRefused(move: MonthMove): String? = if (move.alone && !move.soleMember()) "reviewer_must_differ" else null

    private fun closeRefused(move: MonthMove): String? = if (move.status == CHECKED && move.approvalRequired) "approval_required" else null
}
