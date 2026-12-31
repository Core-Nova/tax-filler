package bg.taxfiller.compliance.model

import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId

/**
 * Why a partner keeps a file longer (contract `RetentionReason`). Neutral on purpose: a code says which date it
 * changes, never what led to it (no tipping-off).
 */
object RetentionReasons {
    /** A later end date, within [RetentionPolicy.maxExtension]. */
    const val LONGER_TERM = "longer_term"

    /** The period is counted from the first day of a calendar year. */
    const val CALENDAR_YEAR = "calendar_year"
    val ALL = listOf(LONGER_TERM, CALENDAR_YEAR)
}

/** Why a partner holds a file (contract `HoldReason`); as neutral as [RetentionReasons]. */
object HoldReasons {
    const val FIRM_DECISION = "firm_decision"
    const val LEGAL_CLAIM = "legal_claim"
    val ALL = listOf(FIRM_DECISION, LEGAL_CLAIM)
}

/**
 * The dates a file's `keepUntil` comes from: [baseUntil], the end of the ordinary period (null while the client is
 * active; counted from the rejection when a prospect's file was rejected and no relationship began); [countFrom], a later start a partner set; [longerUntil], a later end a partner set.
 */
data class RetentionDates(
    val baseUntil: LocalDate? = null,
    val countFrom: LocalDate? = null,
    val longerUntil: LocalDate? = null,
) {
    /** The day the file is kept until: the later of the ordinary and the longer end; null while the client is active. */
    val keepUntil: LocalDate? get() = baseUntil?.let { listOfNotNull(it, longerUntil).max() }

    /** Whether a partner changed anything. */
    val changedByPartner: Boolean get() = countFrom != null || longerUntil != null

    /** The client came back: no end date, what the partner set stays for the next time the relationship ends. */
    fun resumed(): RetentionDates = copy(baseUntil = null)
}

/**
 * How long the files of a former client are kept `[verify]`: 5 years after the relationship ends (ЗМИП чл. 67, ал. 1
 * and 2), and at most [maxExtension] more (ал. 6). Set in config (`taxfiller.compliance.retention.*`). A partner may
 * only lengthen: every operation refuses a date that is not later than the one in force.
 */
data class RetentionPolicy(
    val period: Period,
    val maxExtension: Period = Period.ofYears(DEFAULT_MAX_EXTENSION_YEARS),
) {
    /** The day a file is kept until when the relationship ended at [since]: that calendar day in [zone] plus the period. */
    fun keepUntil(
        since: Instant,
        zone: ZoneId,
    ): LocalDate = LocalDate.ofInstant(since, zone).plus(period)

    /** The relationship ended and its period runs to [until], or longer when a partner set a later start. */
    fun ended(
        dates: RetentionDates,
        until: LocalDate,
    ): RetentionDates = dates.copy(baseUntil = listOfNotNull(until, dates.countFrom?.plus(period)).max())

    /** Keeps the file until [until]: later than now, at most [maxExtension] after the ordinary end. */
    fun longer(
        dates: RetentionDates,
        until: LocalDate,
    ): RetentionDates {
        val base = dates.baseUntil ?: refuse(KEEP_UNTIL, "no_end_date")
        if (!until.isAfter(dates.keepUntil)) refuse(KEEP_UNTIL, NOT_LATER)
        if (until.isAfter(base.plus(maxExtension))) refuse(KEEP_UNTIL, TOO_LATE)
        return dates.copy(longerUntil = until)
    }

    /** Counts the period from [start], the first day of a calendar year no later than the one after [today]'s. */
    fun countedFrom(
        dates: RetentionDates,
        start: LocalDate,
        today: LocalDate,
    ): RetentionDates {
        if (start.dayOfYear != 1) refuse(COUNT_FROM, "not_year_start")
        if (start.year > today.year + 1) refuse(COUNT_FROM, TOO_LATE)
        val end = start.plus(period)
        val laterStart = dates.countFrom == null || start.isAfter(dates.countFrom)
        val laterEnd = dates.baseUntil == null || end.isAfter(dates.baseUntil)
        if (!laterStart || !laterEnd) refuse(COUNT_FROM, NOT_LATER)
        return dates.copy(baseUntil = dates.baseUntil?.let { end }, countFrom = start)
    }

    private fun refuse(
        field: String,
        code: String,
    ): Nothing = throw ValidationFailedException(field, code)

    companion object {
        const val DEFAULT_MAX_EXTENSION_YEARS = 2
        const val KEEP_UNTIL = "keepUntil"
        const val COUNT_FROM = "countFrom"
        private const val NOT_LATER = "not_later"
        private const val TOO_LATE = "too_late"
    }
}
