package bg.taxfiller.audit.service

import bg.taxfiller.audit.repository.DecisionPurger
import bg.taxfiller.audit.repository.ErasedSubjectWriter
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

/** What a retention run removed and up to which day. */
data class RetentionResult(
    val cutoff: LocalDate,
    val records: Long,
    val erasedSubjects: Int,
)

/**
 * Design A-PV-5: the trail keeps the current calendar year and the [retentionYears] before it, then deletes whole
 * days through the database's `purge_decision_records`, the only path the append-only trigger lets through. The
 * database refuses a cutoff inside the five-year floor; a shorter setting stops the service at start.
 */
class RetentionService(
    private val purger: DecisionPurger,
    private val erased: ErasedSubjectWriter,
    private val clock: Clock,
    private val retentionYears: Int,
) {
    init {
        require(retentionYears >= MIN_YEARS) { "taxfiller.audit.retention-years must be at least $MIN_YEARS" }
    }

    /** 1 January of the first year still kept. */
    fun cutoff(today: LocalDate = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)): LocalDate =
        LocalDate.of(today.year - retentionYears, 1, 1)

    fun purge(): RetentionResult {
        val cutoff = cutoff()
        val records = purger.purgeBefore(cutoff)
        val subjects = erased.purgeErasedBefore(cutoff.atStartOfDay(ZoneOffset.UTC).toInstant())
        return RetentionResult(cutoff, records, subjects)
    }

    companion object {
        /** The legal floor the database also enforces. */
        const val MIN_YEARS = 5
    }
}
