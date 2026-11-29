package bg.taxfiller.admin.service

import bg.taxfiller.admin.model.UsageRange
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit

/**
 * Whether a usage range makes sense. Who may read usage is declared on the controller (`@Requires("usage.read")`) and
 * decided by the shared decision function: the staff roles whose catalogue bundle holds it, in person with a second factor.
 */
class UsageRequestGate {
    /** Parses and checks `from`, `to` and `taxYear`; every failure is a 400 with its own code. */
    fun range(
        from: String?,
        to: String?,
        taxYear: String?,
    ): UsageRange {
        val start = day(from, "from")
        val end = day(to, "to")
        if (end.isBefore(start)) throw bad("invalid_range", "from is after to")
        if (ChronoUnit.DAYS.between(start, end) + 1 > UsageRange.MAX_DAYS) {
            throw bad("range_too_long", "at most ${UsageRange.MAX_DAYS} days")
        }
        return UsageRange(start, end, taxYear?.let(::year))
    }

    private fun day(
        value: String?,
        name: String,
    ): LocalDate {
        if (value.isNullOrBlank()) throw bad("missing_$name", "$name is required (YYYY-MM-DD)")
        return try {
            LocalDate.parse(value)
        } catch (_: DateTimeParseException) {
            throw bad("invalid_date", "$name must be a calendar day YYYY-MM-DD")
        }
    }

    private fun year(value: String): Int {
        val year = value.toIntOrNull()
        if (year == null || year !in MIN_YEAR..MAX_YEAR) throw bad("invalid_tax_year", "taxYear must be a year")
        return year
    }

    private fun bad(
        code: String,
        detail: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, "Invalid usage query", detail)

    private companion object {
        const val MIN_YEAR = 2000
        const val MAX_YEAR = 2100
    }
}
