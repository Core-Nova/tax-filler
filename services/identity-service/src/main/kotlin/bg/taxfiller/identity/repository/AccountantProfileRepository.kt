package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.AccountantProfileEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Accountant profiles (V16): the application a person submits and the staff decision on it. */
@Repository
class AccountantProfileRepository(
    private val jdbc: JdbcClient,
) {
    fun find(userId: UUID): AccountantProfileEntity? =
        jdbc
            .sql("$SELECT where p.user_id = ?")
            .param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** The profile row locked for a decision, so two staff members cannot decide on it at once. */
    fun findForUpdate(userId: UUID): AccountantProfileEntity? =
        jdbc
            .sql("$SELECT where p.user_id = ? for update of p")
            .param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Profiles in [status], oldest submission first; accounts that are deleted are left out. */
    fun listByStatus(
        status: String,
        limit: Int,
    ): List<AccountantProfileEntity> =
        jdbc
            .sql("$SELECT where p.status = ? and u.status <> 'deleted' order by p.submitted_at, p.user_id limit ?")
            .params(status, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    fun isVerified(userId: UUID): Boolean =
        jdbc
            .sql("select count(*) from accountant_profile where user_id = ? and status = 'verified'")
            .param(userId)
            .query(Long::class.java)
            .single() > 0

    /** Stores a new or renewed application as pending; the previous decision is cleared (the audit log keeps it). */
    fun submit(
        userId: UUID,
        displayName: String,
        registrationNumber: String?,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into accountant_profile (user_id, display_name, registration_number, status, submitted_at, updated_at)
                values (?, ?, ?, 'pending', ?, ?)
                on conflict (user_id) do update
                   set display_name = excluded.display_name, registration_number = excluded.registration_number,
                       status = 'pending', submitted_at = excluded.submitted_at, decided_by = null, decided_at = null,
                       decision_reason = null, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(userId, displayName, registrationNumber, Timestamp.from(at), Timestamp.from(at))
            .update()
    }

    fun decide(
        userId: UUID,
        status: String,
        decidedBy: UUID?,
        at: Instant,
        reason: String,
    ) {
        jdbc
            .sql(
                """
                update accountant_profile
                   set status = ?, decided_by = ?, decided_at = ?, decision_reason = ?, updated_at = ?
                 where user_id = ?
                """.trimIndent(),
            ).params(status, decidedBy, Timestamp.from(at), reason, Timestamp.from(at), userId)
            .update()
    }

    private fun map(rs: ResultSet) =
        AccountantProfileEntity(
            userId = rs.getObject("user_id", UUID::class.java),
            displayName = rs.getString("display_name"),
            registrationNumber = rs.getString("registration_number"),
            status = rs.getString("status"),
            submittedAt = rs.getTimestamp("submitted_at").toInstant(),
            decidedBy = rs.getObject("decided_by", UUID::class.java),
            decidedAt = rs.getTimestamp("decided_at")?.toInstant(),
            decisionReason = rs.getString("decision_reason"),
            email = rs.getString("email"),
        )

    private companion object {
        const val SELECT =
            "select p.user_id, p.display_name, p.registration_number, p.status, p.submitted_at, p.decided_by, p.decided_at, " +
                "p.decision_reason, u.email from accountant_profile p join app_user u on u.id = p.user_id "
    }
}
