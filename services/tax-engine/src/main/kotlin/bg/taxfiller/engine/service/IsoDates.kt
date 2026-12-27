package bg.taxfiller.engine.service

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** Reads a date a caller sends as text; the refusal names no value, only the rule. */
object IsoDates {
    /** How far from the pack's year a date may be: a pack knows nothing of other decades. */
    private const val YEARS_AWAY = 5

    /** [text] as a date within a few years of [taxYear], else 400 `validation_failed`. */
    fun parse(
        text: String?,
        taxYear: Int,
    ): LocalDate {
        val date =
            try {
                text?.let(LocalDate::parse)
            } catch (_: DateTimeParseException) {
                null
            }
        if (date == null || date.year !in taxYear - YEARS_AWAY..taxYear + YEARS_AWAY) {
            throw ProblemException(
                HttpStatus.BAD_REQUEST,
                "validation_failed",
                "Some fields are not valid",
                "A date YYYY-MM-DD near the tax year is needed",
            )
        }
        return date
    }
}
