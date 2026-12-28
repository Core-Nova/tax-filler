package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.SlotCase
import bg.taxfiller.billing.model.SlotStore
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [SlotStore] on `slot_entitlement` and `slot_use` (V3); row-level security on the bound workspace does the scoping. */
class JdbcSlotRepository(
    private val jdbc: JdbcClient,
) : SlotStore {
    override fun limit(
        workspaceId: UUID,
        season: Int,
    ): Int =
        jdbc
            .sql("select count from slot_entitlement where workspace_id = ? and season = ?")
            .params(workspaceId, season)
            .query(Int::class.java)
            .optional()
            .orElse(0)

    override fun used(
        workspaceId: UUID,
        season: Int,
    ): Int =
        jdbc
            .sql(
                "select count(distinct taxpayer_id) from slot_use where workspace_id = ? and season = ? and freed_at is null",
            ).params(workspaceId, season)
            .query(Int::class.java)
            .single()

    override fun holds(
        workspaceId: UUID,
        season: Int,
        taxpayerId: UUID,
    ): Boolean =
        jdbc
            .sql(
                "select exists (select 1 from slot_use where workspace_id = ? and season = ? and taxpayer_id = ? and freed_at is null)",
            ).params(workspaceId, season, taxpayerId)
            .query(Boolean::class.java)
            .single()

    override fun setLimit(
        workspaceId: UUID,
        season: Int,
        count: Int,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into slot_entitlement (workspace_id, season, count, updated_by, updated_at) values (?, ?, ?, ?, ?)
                on conflict (workspace_id, season) do update
                    set count = excluded.count, updated_by = excluded.updated_by, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(workspaceId, season, count, by, Timestamp.from(at))
            .update()
    }

    override fun taken(case: SlotCase) {
        insert(case, "null", "null", "on conflict (case_id) do nothing")
    }

    override fun prepared(case: SlotCase) {
        insert(
            case,
            "?",
            "null",
            // read after `freed`: a prepared case keeps its slot whatever order the events come in
            "on conflict (case_id) do update set prepared_at = coalesce(slot_use.prepared_at, excluded.prepared_at), freed_at = null",
        )
    }

    override fun freed(case: SlotCase) {
        insert(
            case,
            "null",
            "?",
            "on conflict (case_id) do update set freed_at = excluded.freed_at " +
                "where slot_use.prepared_at is null and slot_use.freed_at is null",
        )
    }

    /** The one statement all three events write: the case's row with [prepared] and [freed] ("?" binds the event time). */
    private fun insert(
        case: SlotCase,
        prepared: String,
        freed: String,
        onConflict: String,
    ) {
        val at = Timestamp.from(case.at)
        val extra = listOf(prepared, freed).filter { it == "?" }.map { at }
        jdbc
            .sql(
                "insert into slot_use (case_id, workspace_id, season, taxpayer_id, taken_at, prepared_at, freed_at) " +
                    "values (?, ?, ?, ?, ?, $prepared, $freed) $onConflict",
            ).params(listOf(case.caseId, case.workspaceId, case.season, case.taxpayerId, at) + extra)
            .update()
    }
}
