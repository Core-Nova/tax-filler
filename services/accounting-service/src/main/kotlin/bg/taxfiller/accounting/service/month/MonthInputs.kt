package bg.taxfiller.accounting.service.month

import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.month.Filing
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.month.MonthSteps
import bg.taxfiller.accounting.model.month.Step
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.TransitionNotAllowedException
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.util.HexFormat

/** Reads the fields the moves of a month ask for; 400 on `input.<field>` when one does not fit. */
internal object MonthInputs {
    private const val NUMBER_MAX = 40

    fun filing(
        input: Map<String, String?>,
        by: String,
        now: Instant,
    ): Filing {
        val number = input[MonthStatus.INCOMING_NUMBER]?.trim().orEmpty()
        val day = input[MonthStatus.FILED_ON]?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        val errors = FieldErrors()
        errors.require(number.isNotEmpty(), "input.${MonthStatus.INCOMING_NUMBER}", "required")
        errors.require(number.length <= NUMBER_MAX, "input.${MonthStatus.INCOMING_NUMBER}", "too_long")
        errors.require(day != null && !day.isAfter(AbsenceCover.dayOf(now)), "input.${MonthStatus.FILED_ON}", "invalid")
        errors.throwIfAny()
        return Filing(number, day!!, by)
    }

    fun reason(input: Map<String, String?>): String {
        val reason = input[MonthStatus.REASON]?.trim().orEmpty()
        if (reason.isEmpty()) throw ValidationFailedException("input.${MonthStatus.REASON}", "required")
        if (reason.length > ActivityLog.NOTE_MAX) throw ValidationFailedException("input.${MonthStatus.REASON}", "too_long")
        return reason
    }
}

/** What a move does to the steps of a month, VAT or payroll. */
internal object MonthMoves {
    /** The history note of an approval nobody else in the firm could give. */
    private const val NO_SECOND_REVIEWER = "no_second_reviewer"

    /** What the history says beside a move: that nobody else could approve, or why the month was reopened. */
    fun note(
        move: String,
        alone: Boolean,
        steps: MonthSteps,
    ): String? =
        when (move) {
            MonthStatus.APPROVE -> NO_SECOND_REVIEWER.takeIf { alone }
            MonthStatus.REOPEN -> steps.reopenReason
            else -> null
        }

    /** The steps after the month in [from] moved as [command] asks, by [step]'s person at its moment. */
    fun after(
        steps: MonthSteps,
        from: String,
        command: MoveCommand,
        step: Step,
    ): MonthSteps =
        when (command.to) {
            MonthStatus.CHECKED -> steps.copy(checked = step, approved = null)
            MonthStatus.APPROVED -> steps.copy(approved = step)
            MonthStatus.CLOSED -> steps.copy(closed = step, closes = steps.closes + 1)
            MonthStatus.FILED -> steps.copy(filed = MonthInputs.filing(command.input, step.by, step.at))
            MonthStatus.OPEN -> reopened(steps, from, command)
            else -> throw TransitionNotAllowedException(from, command.to)
        }

    private fun reopened(
        steps: MonthSteps,
        from: String,
        command: MoveCommand,
    ): MonthSteps =
        MonthSteps(
            reopenReason = if (from in MonthStatus.DONE) MonthInputs.reason(command.input) else steps.reopenReason,
            closes = steps.closes,
            filedBefore = steps.filedBefore || steps.filed != null,
        )
}

/** SHA-256 in hex, for what a month was closed with. */
internal fun sha256(content: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content))
