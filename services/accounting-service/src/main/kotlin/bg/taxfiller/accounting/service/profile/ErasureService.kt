package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.ProfileChange
import bg.taxfiller.accounting.event.ProfileFacts
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.ErasureResult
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

/**
 * Erases an entity's bookkeeping when its retention is over: a partner asks for it, nothing is deleted by itself (a
 * legal hold lives in document-service, not here). Refused while the client group is not a former one or
 * [retentionYears] have not passed since the end of the last year the books cover.
 */
class ErasureService(
    private val sources: ErasureSources,
    private val support: RecordSupport,
    private val events: AccountingEventRecorder,
    private val retentionYears: Long,
) {
    /** What an erasure removes ([dryRun]), or removes it; 409 `retention_running` with the last day it must be kept. */
    fun erase(
        caller: Caller,
        profileId: UUID,
        dryRun: Boolean,
    ): ErasureResult =
        support.transactions.inFirm(caller.firmId) {
            val profile = sources.profiles.lock(caller.firmId, profileId) ?: throw NotFoundException()
            val keepUntil = keepUntil(caller.firmId, profile.clientId, profile.entityId)
            val counts = sources.erasure.count(caller.firmId, profile.entityId)
            val result = ErasureResult(dryRun, counts.periods, counts.entries, counts.snapshots, keepUntil)
            if (!dryRun) {
                val over = keepUntil != null && AbsenceCover.dayOf(support.now()).isAfter(keepUntil)
                if (!over) throw RetentionRunningException(keepUntil?.toString())
                sources.erasure.erase(caller.firmId, profileId, profile.entityId)
                val ref = RecordRef(caller.firmId, RecordTypes.PROFILE, profileId)
                support.line(ref, HistoryLine(support.now(), caller.actorId, HistoryKind.DELETED, note = "erased"))
                events.profileChanged(
                    caller.eventActorId,
                    ProfileFacts(caller.firmId, profileId, profile.clientId, profile.entityId, ProfileChange.ERASED),
                )
            }
            result
        }

    /** The last day the books must be kept, or null while the firm still works for the client. */
    private fun keepUntil(
        firmId: UUID,
        clientId: UUID,
        entityId: UUID,
    ): LocalDate? {
        val status = sources.statuses.find(firmId, clientId)?.takeIf { it.status == ClientStatusService.FORMER } ?: return null
        val lastMonth = sources.erasure.lastMonth(firmId, entityId)?.let(YearMonth::parse)
        val lastYear = maxOf(AbsenceCover.dayOf(status.since).year, lastMonth?.year ?: 0)
        return LocalDate.of(lastYear, Month.DECEMBER, LAST_DAY).plusYears(retentionYears)
    }

    private companion object {
        const val LAST_DAY = 31
    }
}
