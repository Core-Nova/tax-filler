package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.SlotCase
import bg.taxfiller.billing.model.SlotCount
import bg.taxfiller.billing.model.SlotStore
import bg.taxfiller.billing.model.SlotTotals
import bg.taxfiller.billing.model.ValidationFailedException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * The cached counter of a workspace's slots per season (AC08): [used] and [limit] are read from the tables at most once
 * per [ttl] and dropped when this service changes them, so the decision `slotAvailable` of other services does not
 * count rows per request. The cache lives in one instance: with several replicas a change made on another one shows
 * here within [ttl] (the decision's slack; the tables, not the cache, are the truth).
 */
class SlotCounter(
    private val store: SlotStore,
    private val transactions: FirmTransactions,
    private val clock: Clock,
    private val ttl: Duration,
) {
    private data class Key(
        val workspaceId: UUID,
        val season: Int,
    )

    private data class Entry(
        val totals: SlotTotals,
        val expiresAt: Instant,
    )

    private val cache = ConcurrentHashMap<Key, Entry>()

    fun totals(
        workspaceId: UUID,
        season: Int,
    ): SlotTotals {
        val key = Key(workspaceId, season)
        val now = clock.instant()
        cache[key]?.takeIf { it.expiresAt.isAfter(now) }?.let { return it.totals }
        val fresh = read(workspaceId, season)
        cache[key] = Entry(fresh, now.plus(ttl))
        return fresh
    }

    /** The numbers from the tables, bypassing the cache (the answer of `GET /v1/workspaces/{id}/slots`). */
    fun read(
        workspaceId: UUID,
        season: Int,
    ): SlotTotals = transactions.inFirm(workspaceId) { SlotTotals(store.used(workspaceId, season), store.limit(workspaceId, season)) }

    fun invalidate(
        workspaceId: UUID,
        season: Int,
    ) {
        cache.remove(Key(workspaceId, season))
    }
}

/**
 * Client slots (AC08). A slot is the right to work on one client (taxpayer) in a season; the season is the tax year,
 * whatever the country (a client's German and Bulgarian returns of 2026 share one slot). Slots are bought per workspace
 * and season (`slot_entitlement`, set by staff) and used by the first case of a client there (`slot_use`, from filing's
 * case events); a case deleted before it was prepared gives its slot back unless another case of the client holds it.
 */
class SlotService(
    private val store: SlotStore,
    private val transactions: FirmTransactions,
    private val counter: SlotCounter,
    private val clock: Clock,
) {
    /** The slots for the season; [taxpayerId] adds whether that client already holds one. */
    fun count(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID? = null,
        cached: Boolean = false,
    ): SlotCount {
        requireSeason(season)
        val totals = if (cached) counter.totals(workspaceId, season) else counter.read(workspaceId, season)
        val held = taxpayerId?.let { transactions.inFirm(workspaceId) { store.holds(workspaceId, season, it) } }
        return SlotCount(season, totals.used, totals.limit, held)
    }

    /** Sets the number of slots bought for the season (replaces the previous number; 0 is allowed). */
    fun setLimit(
        workspaceId: UUID,
        season: Int,
        count: Int,
        by: String,
    ): SlotCount {
        requireSeason(season)
        transactions.inFirm(workspaceId) { store.setLimit(workspaceId, season, count, by, clock.instant()) }
        counter.invalidate(workspaceId, season)
        return count(workspaceId, season)
    }

    fun caseCreated(case: SlotCase) = change(case) { store.taken(it) }

    fun casePrepared(case: SlotCase) = change(case) { store.prepared(it) }

    fun caseDeleted(case: SlotCase) = change(case) { store.freed(it) }

    private fun requireSeason(season: Int) {
        if (season !in SEASONS) throw ValidationFailedException("season", "out_of_range")
    }

    private fun change(
        case: SlotCase,
        write: (SlotCase) -> Unit,
    ) {
        transactions.inFirm(case.workspaceId) { write(case) }
        counter.invalidate(case.workspaceId, case.season)
    }

    private companion object {
        /** The tax years the slot tables accept (their check constraint). */
        val SEASONS = 2000..2100
    }
}
