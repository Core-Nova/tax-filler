package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.BreakGlassReason
import bg.taxfiller.identity.model.BreakGlassSession
import bg.taxfiller.identity.model.BreakGlassStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `break_glass_session` (PV13). State changes are conditional updates, so two callers cannot both win. */
@Repository
class BreakGlassRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(session: BreakGlassSession) {
        jdbc
            .sql(
                """
                insert into break_glass_session (id, ticket, reason, requested_by, target_user, status, created_at)
                values (?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                session.id,
                session.ticket,
                session.reason.code,
                session.requestedBy,
                session.targetUser,
                session.status.code,
                pgTime(session.createdAt),
            ).update()
    }

    fun findById(id: UUID): BreakGlassSession? =
        jdbc
            .sql("select * from break_glass_session where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Pending requests created after [since], oldest first (the approval queue). */
    fun listPending(since: Instant): List<BreakGlassSession> =
        jdbc
            .sql("select * from break_glass_session where status = 'pending' and created_at > ? order by created_at")
            .param(pgTime(since))
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** pending → approved or rejected by [by]; false when the request was not pending any more. */
    fun decide(
        id: UUID,
        to: BreakGlassStatus,
        by: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update break_glass_session set status = ?, decided_by = ?, decided_at = ? where id = ? and status = 'pending'")
            .params(to.code, by, pgTime(at), id)
            .update() == 1

    /** approved → opened, once; false when it was not approved (or already opened). */
    fun markOpened(
        id: UUID,
        at: Instant,
        expiresAt: Instant,
    ): Boolean =
        jdbc
            .sql("update break_glass_session set status = 'opened', opened_at = ?, expires_at = ? where id = ? and status = 'approved'")
            .params(pgTime(at), pgTime(expiresAt), id)
            .update() == 1

    /** The requests one staff member filed, newest first, at most [limit]. */
    fun listByRequester(
        requester: UUID,
        limit: Int,
    ): List<BreakGlassSession> =
        jdbc
            .sql("select * from break_glass_session where requested_by = ? order by created_at desc limit ?")
            .params(requester, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** opened → ended at [at], while the token still runs; false when it was not open or had already expired. */
    fun markEnded(
        id: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update break_glass_session set status = 'ended', ended_at = ? where id = ? and status = 'opened' and expires_at > ?")
            .params(pgTime(at), id, pgTime(at))
            .update() == 1

    private fun map(rs: ResultSet): BreakGlassSession =
        BreakGlassSession(
            id = rs.getObject("id", UUID::class.java),
            ticket = rs.getString("ticket"),
            reason = requireNotNull(BreakGlassReason.of(rs.getString("reason"))),
            requestedBy = rs.getObject("requested_by", UUID::class.java),
            targetUser = rs.getObject("target_user", UUID::class.java),
            status = BreakGlassStatus.of(rs.getString("status")),
            decidedBy = rs.getObject("decided_by", UUID::class.java),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            decidedAt = rs.getTimestamp("decided_at")?.toInstant(),
            openedAt = rs.getTimestamp("opened_at")?.toInstant(),
            expiresAt = rs.getTimestamp("expires_at")?.toInstant(),
            endedAt = rs.getTimestamp("ended_at")?.toInstant(),
        )
}
