package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.accounting.repository.ErasureStore
import bg.taxfiller.accounting.service.ClientStatusService
import bg.taxfiller.records.AbsenceCover
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.Month
import java.time.YearMonth
import java.util.UUID

/** How many years after their last year the records are kept: the books, and payroll with its own, longer term. */
data class RetentionYears(
    val books: Long,
    val payroll: Long,
)

/** How long the records of an entity must be kept: from the end of the last year they cover, once the client group is a former one. */
class Retention(
    private val statuses: ClientStatusStore,
    private val erasure: ErasureStore,
    private val years: RetentionYears,
    private val clock: Clock,
) {
    /** The last day the books (VAT, double-entry, company tax) are kept; null while the firm still works for the client. */
    fun booksUntil(
        firmId: UUID,
        clientId: UUID,
        entityId: UUID,
    ): LocalDate? = keepUntil(formerSince(firmId, clientId), erasure.lastMonth(firmId, entityId), years.books)

    /** The last day payroll up to [lastMonth] is kept; null while the firm still works for the client. */
    fun payrollUntil(
        firmId: UUID,
        clientId: UUID,
        lastMonth: String?,
    ): LocalDate? = keepUntil(formerSince(firmId, clientId), lastMonth, years.payroll)

    fun over(keepUntil: LocalDate?): Boolean = keepUntil != null && AbsenceCover.dayOf(clock.instant()).isAfter(keepUntil)

    /** When the firm stopped working for the client group, or null when it did not or nobody said so. */
    fun formerSince(
        firmId: UUID,
        clientId: UUID,
    ): Instant? = statuses.find(firmId, clientId)?.takeIf { it.status == ClientStatusService.FORMER }?.since

    private fun keepUntil(
        since: Instant?,
        lastMonth: String?,
        years: Long,
    ): LocalDate? {
        if (since == null) return null
        val lastYear = maxOf(AbsenceCover.dayOf(since).year, lastMonth?.let(YearMonth::parse)?.year ?: 0)
        return LocalDate.of(lastYear, Month.DECEMBER, LAST_DAY).plusYears(years)
    }

    private companion object {
        const val LAST_DAY = 31
    }
}
