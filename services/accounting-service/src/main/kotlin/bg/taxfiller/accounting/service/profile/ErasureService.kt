package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.ProfileChange
import bg.taxfiller.accounting.event.ProfileFacts
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ErasureResult
import bg.taxfiller.accounting.model.PayrollErasure
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RetentionRunningException
import bg.taxfiller.accounting.repository.ClientStatusStore
import bg.taxfiller.accounting.repository.ErasureStore
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.ClientStatusService
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import java.time.Instant
import java.time.LocalDate
import java.time.Month
import java.time.YearMonth
import java.util.UUID

/** The tables an erasure reads. */
data class ErasureSources(
    val profiles: ProfileStore,
    val statuses: ClientStatusStore,
    val erasure: ErasureStore,
)

/** How many years after their last year the records are kept: the books, and payroll with its own, longer term. */
data class RetentionYears(
    val books: Long,
    val payroll: Long,
)

/**
 * Erases an entity's bookkeeping when its retention is over: a partner asks for it, nothing is deleted by itself (a
 * legal hold lives in document-service, not here). Refused while the client group is not a former one or the years have
 * not passed since the end of the last year the records cover. Payroll is kept longer: while its term runs an erasure
 * removes the VAT and double-entry books and the company tax years only, and the profile stays with the payroll records.
 */
class ErasureService(
    private val sources: ErasureSources,
    private val support: RecordSupport,
    private val events: AccountingEventRecorder,
    private val years: RetentionYears,
) {
    /** What an erasure removes ([dryRun]), or removes it; 409 `retention_running` with the last day it must be kept. */
    fun erase(
        caller: Caller,
        profileId: UUID,
        dryRun: Boolean,
    ): ErasureResult =
        support.transactions.inFirm(caller.firmId) {
            val profile = sources.profiles.lock(caller.firmId, profileId) ?: throw NotFoundException()
            val counts = sources.erasure.count(caller.firmId, profile.entityId)
            val journal = sources.erasure.countJournal(caller.firmId, profile.entityId)
            val payroll = sources.erasure.countPayroll(caller.firmId, profile.entityId)
            val since =
                sources.statuses
                    .find(caller.firmId, profile.clientId)
                    ?.takeIf { it.status == ClientStatusService.FORMER }
                    ?.since
            val books = keepUntil(since, sources.erasure.lastMonth(caller.firmId, profile.entityId), years.books)
            val people = keepUntil(since, payroll.lastMonth, years.payroll)
            val withPayroll = !payroll.any || over(people)
            if (!dryRun) {
                if (!over(books)) throw RetentionRunningException(books?.toString())
                erase(caller, profile, withPayroll)
            }
            ErasureResult(
                dryRun = dryRun,
                periods = counts.periods,
                entries = counts.entries,
                snapshots = counts.snapshots,
                keepUntil = books,
                payroll =
                    PayrollErasure(payroll.people, payroll.runs, payroll.snapshots, people, erased = !dryRun && withPayroll)
                        .takeIf { payroll.any },
                bookkeeping = journal.takeIf { it.accounts > 0 },
                corporateYears = counts.corporateYears,
            )
        }

    private fun erase(
        caller: Caller,
        profile: EntityRecordRow,
        withPayroll: Boolean,
    ) {
        sources.erasure.eraseBooks(caller.firmId, profile.entityId)
        if (withPayroll) {
            sources.erasure.erasePayroll(caller.firmId, profile.entityId)
            sources.erasure.eraseProfile(caller.firmId, profile.id)
        }
        val ref = RecordRef(caller.firmId, RecordTypes.PROFILE, profile.id)
        val note = if (withPayroll) "erased" else "books_erased"
        support.line(ref, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED, note = note))
        val change = if (withPayroll) ProfileChange.ERASED else ProfileChange.EDITED
        val facts = ProfileFacts(caller.firmId, profile.id, profile.clientId, profile.entityId, change)
        events.profileChanged(caller.eventActorId, facts)
    }

    private fun over(keepUntil: LocalDate?) = keepUntil != null && AbsenceCover.dayOf(support.now()).isAfter(keepUntil)

    /**
     * The last day records up to [lastMonth] must be kept, or null while the firm still works for the client ([since]:
     * the day it stopped).
     */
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
