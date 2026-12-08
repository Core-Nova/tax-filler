package bg.taxfiller.work.service

import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import java.time.Instant

/** Reading the free-text fields of a move's or an answer's `input`: trimmed, length-checked, named `input.<field>` in errors. */
internal object MoveInputs {
    private const val INPUT = "input"

    /** The text in [field] (at most [max] characters), or null when it is missing or blank. */
    fun text(
        context: TransitionContext,
        field: String,
        max: Int,
    ): String? {
        val value = context.input[field] ?: return null
        val text = (value as? String)?.trim() ?: throw ValidationFailedException("$INPUT.$field", "invalid")
        if (text.length > max) throw ValidationFailedException("$INPUT.$field", "too_long")
        return text.ifEmpty { null }
    }

    /** As [text], but a missing or blank value is 400 `required`. */
    fun requiredText(
        context: TransitionContext,
        field: String,
        max: Int,
    ): String = text(context, field, max) ?: throw ValidationFailedException("$INPUT.$field", "required")
}

/** Shared checks on the times of meetings and slots. */
internal object TimeRules {
    /** 400 `before_start` on [endField] when [end] is not after [start]. */
    fun requireAfter(
        start: Instant?,
        end: Instant?,
        endField: String,
    ) {
        if (start != null && end != null && !end.isAfter(start)) throw ValidationFailedException(endField, "before_start")
    }

    fun instantIn(text: String): Instant? = runCatching { Instant.parse(text) }.getOrNull()
}
