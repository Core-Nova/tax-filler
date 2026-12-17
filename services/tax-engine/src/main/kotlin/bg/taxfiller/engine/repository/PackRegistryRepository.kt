package bg.taxfiller.engine.repository

import bg.taxfiller.engine.model.ChangeState
import bg.taxfiller.engine.model.PackChange
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.jurisdiction.JurisdictionKey
import java.time.Instant
import java.util.UUID

/** The pack registry's tables (`jurisdiction_pack`, `pack_change`, CY07). */
interface PackRegistryRepository {
    /** Inserts [pack] unless its country, year and version are registered already; true when it was inserted. */
    fun insertIfAbsent(pack: RegisteredPack): Boolean

    fun find(id: UUID): RegisteredPack?

    fun find(
        key: JurisdictionKey,
        packVersion: String,
    ): RegisteredPack?

    /** Every registered pack, by country, year and creation. */
    fun all(): List<RegisteredPack>

    /**
     * Applies an approved [change]: status and open dates, the approver; for a publish also who asked for it and when.
     */
    fun applyStatus(
        id: UUID,
        change: PackChange,
        decidedBy: String,
        at: Instant,
    )

    fun insertChange(change: PackChange)

    fun findChange(id: UUID): PackChange?

    /** The pending change of a pack, if any (at most one). */
    fun pendingChange(packId: UUID): PackChange?

    /** Pending changes and the last [limit] decided ones, newest first. */
    fun changes(limit: Int): List<PackChange>

    /** Decides a pending change; false when it was not pending any more (someone else decided first). */
    fun decide(
        id: UUID,
        state: ChangeState,
        decidedBy: String,
        at: Instant,
    ): Boolean

    /** Status of a pack, for the transition check inside the approving transaction (row locked). */
    fun lockStatus(id: UUID): PackStatus?
}
