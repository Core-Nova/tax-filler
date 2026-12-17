package bg.taxfiller.billing.model

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** A workspace's client slots for one season: [used] of [limit]; [held] says whether one asked taxpayer holds a slot. */
data class SlotCount(
    val season: Int,
    val used: Int,
    val limit: Int,
    val held: Boolean? = null,
)

/** The two numbers of a season that the cached counter keeps (what the decision needs besides `held`). */
data class SlotTotals(
    val used: Int,
    val limit: Int,
)

/**
 * What billing reads of filing's `case.created`, `case.prepared` and `case.deleted` payloads (CaseEvent in the asyncapi
 * file): ids and the tax year only. [workspaceId] and [taxpayerId] are set only on a case a workspace holds for a
 * managed taxpayer; a personal case has neither and takes no slot.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CaseSlotEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val caseId: UUID,
    val taxYear: Int,
    val workspaceId: UUID? = null,
    val taxpayerId: UUID? = null,
)

/** The facts of one case a slot is counted from. */
data class SlotCase(
    val workspaceId: UUID,
    val season: Int,
    val taxpayerId: UUID,
    val caseId: UUID,
    val at: Instant,
)

/** Storage of the slot tables; every call runs in a transaction that bound the workspace. */
interface SlotStore {
    /** The slots bought for the season; 0 without a row. */
    fun limit(
        workspaceId: UUID,
        season: Int,
    ): Int

    /** Clients holding a slot: distinct taxpayers with a case in the season that has not been freed. */
    fun used(
        workspaceId: UUID,
        season: Int,
    ): Int

    fun holds(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
    ): Boolean

    fun setLimit(
        workspaceId: UUID,
        season: Int,
        count: Int,
        by: String,
        at: Instant,
    )

    /** A case exists (`case.created`): takes the slot unless the case was freed or prepared before; once per case. */
    fun taken(case: SlotCase)

    /** A case was prepared: its slot is kept for good (a later deletion frees nothing). */
    fun prepared(case: SlotCase)

    /** A case was deleted: frees its slot unless it was prepared; a deletion seen before its creation is remembered. */
    fun freed(case: SlotCase)
}
