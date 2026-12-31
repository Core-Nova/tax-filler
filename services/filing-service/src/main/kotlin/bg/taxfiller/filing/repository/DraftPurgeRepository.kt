package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.StaleDraft
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * V17: unfinished returns of a taxpayer's own (no workspace: a workspace's cases are the firm's, a controller of its own)
 * that have not changed (`tax_case.updated_at`, moved by every data write and status change), and their warnings
 * (`draft_warning`). Statuses come from the caller; the warning claim and the lock are single statements, so two replicas
 * never act on one return.
 */
@Repository
class DraftPurgeRepository(
    private val jdbc: JdbcClient,
) {
    /** Up to [limit] own returns in [statuses] last changed at or before [changedBefore] with no warning yet, oldest first. */
    fun toWarn(
        changedBefore: Instant,
        statuses: List<String>,
        limit: Int,
    ): List<StaleDraft> =
        jdbc
            .sql(
                """
                select c.id, c.taxpayer_id, c.tax_year, c.updated_at
                  from tax_case c
                 where c.workspace_id is null and c.status in (:statuses) and c.updated_at <= :changedBefore
                   and not exists (select 1 from draft_warning w where w.case_id = c.id)
                 order by c.updated_at, c.id
                 limit :limit
                """.trimIndent(),
            ).param("statuses", statuses)
            .param("changedBefore", Timestamp.from(changedBefore))
            .param("limit", limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Records the warning of [caseId]; false when another run already warned about it. */
    fun claimWarning(
        caseId: UUID,
        warnedAt: Instant,
        deleteAfter: Instant,
    ): Boolean =
        jdbc
            .sql("insert into draft_warning (case_id, warned_at, delete_after) values (?, ?, ?) on conflict do nothing")
            .params(caseId, Timestamp.from(warnedAt), Timestamp.from(deleteAfter))
            .update() == 1

    /** Ends the warnings of returns changed since, moved out of [statuses] or taken into a workspace; answers how many. */
    fun cancelResumed(statuses: List<String>): Int =
        jdbc
            .sql(
                """
                delete from draft_warning w
                 using tax_case c
                 where c.id = w.case_id
                   and (c.updated_at > w.warned_at or c.workspace_id is not null or c.status not in (:statuses))
                """.trimIndent(),
            ).param("statuses", statuses)
            .update()

    /** Up to [limit] warned returns whose day has come and that stayed unchanged since [cutoff], oldest first. */
    fun dueForDeletion(
        now: Instant,
        cutoff: Instant,
        statuses: List<String>,
        limit: Int,
    ): List<UUID> =
        jdbc
            .sql(
                """
                select w.case_id from draft_warning w join tax_case c on c.id = w.case_id
                 where $DUE
                 order by w.delete_after, w.case_id
                 limit :limit
                """.trimIndent(),
            ).param("now", Timestamp.from(now))
            .param("cutoff", Timestamp.from(cutoff))
            .param("statuses", statuses)
            .param("limit", limit)
            .query { rs: ResultSet, _: Int -> rs.getObject("case_id", UUID::class.java) }
            .list()

    /** Locks the return and its warning for this transaction when still due; null when it is not, or another replica holds it. */
    fun lockDue(
        caseId: UUID,
        now: Instant,
        cutoff: Instant,
        statuses: List<String>,
    ): StaleDraft? =
        jdbc
            .sql(
                """
                select c.id, c.taxpayer_id, c.tax_year, c.updated_at
                  from draft_warning w join tax_case c on c.id = w.case_id
                 where w.case_id = :caseId and $DUE
                   for update of w, c skip locked
                """.trimIndent(),
            ).param("caseId", caseId)
            .param("now", Timestamp.from(now))
            .param("cutoff", Timestamp.from(cutoff))
            .param("statuses", statuses)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /**
     * Deletes the return (the purge, or its owner, V49): answers, proposals, items, details, computations, history, requests and its warning go with it
     * (`on delete cascade`, as the account erasure relies on); its reminder claims too.
     */
    fun deleteCase(caseId: UUID): Boolean {
        jdbc.sql("delete from reminder_log where subject = ?").param(caseId).update()
        return jdbc.sql("delete from tax_case where id = ?").param(caseId).update() == 1
    }

    private fun map(rs: ResultSet): StaleDraft =
        StaleDraft(
            rs.getObject("id", UUID::class.java),
            rs.getObject("taxpayer_id", UUID::class.java),
            rs.getInt("tax_year"),
            rs.getTimestamp("updated_at").toInstant(),
        )

    private companion object {
        /** Due at `:now`, unchanged since the warning and since `:cutoff`, still own and in `:statuses`. */
        const val DUE =
            "w.delete_after <= :now and c.updated_at <= w.warned_at and c.updated_at <= :cutoff " +
                "and c.workspace_id is null and c.status in (:statuses)"
    }
}
