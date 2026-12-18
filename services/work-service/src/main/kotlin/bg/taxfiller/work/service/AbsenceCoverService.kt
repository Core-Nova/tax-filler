package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordRef
import bg.taxfiller.work.dto.HandBackSummary
import bg.taxfiller.work.model.Actor
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.repository.AbsenceCoverStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What the absence cover works with besides the record core: the cover's own tables, the projection, the flag and JSON. */
data class AbsenceCoverPorts(
    val store: AbsenceCoverStore,
    val absences: AbsenceProjection,
    val flags: FeatureFlags,
    val json: ObjectMapper,
)

/**
 * Absence and cover for tasks (AF05, flag `firm.absence_cover`, read per firm). [sweep] gives open tasks that fall due
 * while their assignee is away to the cover (the rule is libs/records' `AbsenceCover`, as for what the system assigns):
 * the assignee changes, `coveredFor` keeps the member who was away, so the hand-back can name what the cover took and a
 * task moved once is not moved again. What a person assigned is moved too, because the member is away; the history line
 * says `system`. [handBack] is what the cover handled, for the member who is back.
 */
class AbsenceCoverService(
    core: RecordCore,
    private val ports: AbsenceCoverPorts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One pass over every firm with an absence running; returns how many tasks moved. */
    fun sweep(): Int {
        val now = clock.instant()
        val day = AbsenceCover.dayOf(now)
        val firms = transactions.withoutFirm { ports.store.firmsAway(day) }
        return firms
            .filter { ports.flags.enabled(FeatureFlags.ABSENCE_COVER, it.toString(), emptySet()) }
            .sumOf { firmId -> transactions.inFirm(firmId) { moveInFirm(firmId, day, now) } }
    }

    private fun moveInFirm(
        firmId: UUID,
        day: LocalDate,
        now: Instant,
    ): Int =
        ports.store.awayOn(firmId, day).sumOf { (member, lastDay) ->
            ports.store.openTasksDue(firmId, member, day, lastDay).count { move(firmId, it.id, member, now) }
        }

    private fun move(
        firmId: UUID,
        id: UUID,
        member: String,
        now: Instant,
    ): Boolean {
        val task = store.reader.findForUpdate(TaskKind.table, firmId, id)?.let(store.rows::toModel) ?: return false
        val assignee = task.data.path(TaskKind.ASSIGNEE_ID).asText("")
        if (assignee != member || task.data.hasNonNull(RecordKind.COVERED_FOR)) return false
        val cover = ports.absences.coverFor(firmId, member, task.clientId, now) ?: return false
        val data =
            task.data
                .deepCopy()
                .put(TaskKind.ASSIGNEE_ID, cover)
                .put(RecordKind.COVERED_FOR, member)
        store.writer.update(TaskKind.table, store.rows.toRow(task.copy(version = task.version + 1, data = data, updatedAt = now)))
        val line = HistoryLine(now, Actor.SYSTEM_ID, HistoryKind.SYSTEM, changes = MergePatch.changedFields(task.data, data))
        store.activity.add(RecordRef(firmId, TaskKind.type, id), line)
        return true
    }

    /**
     * What the cover took for the caller during their latest absence that ended within [WINDOW_DAYS], or null when
     * there is none (or the flag is off). The ids are the cover's tasks (still theirs to take back with a reassign).
     */
    fun handBack(caller: Caller): HandBackSummary? =
        transactions.inFirm(caller.firmId) {
            if (!ports.flags.enabled(FeatureFlags.ABSENCE_COVER, caller.firmId.toString(), emptySet())) return@inFirm null
            val day = AbsenceCover.dayOf(clock.instant())
            val ended = ports.store.lastEnded(caller.firmId, caller.sub, day, day.minusDays(WINDOW_DAYS)) ?: return@inFirm null
            val tasks = ports.store.coveredTasks(caller.firmId, caller.sub, ended.from)
            HandBackSummary(
                from = ended.from,
                to = ended.to,
                coverId = ended.coverSub?.let(UUID::fromString),
                taskIds = tasks.map { it.first },
                tasksDone = tasks.count { it.second == TaskKind.DONE },
                tasksOpen = tasks.count { it.second != TaskKind.DONE && it.second != TaskKind.CANCELLED },
            )
        }

    companion object {
        /** How long after an absence the summary is still offered. */
        const val WINDOW_DAYS = 14L
    }
}
