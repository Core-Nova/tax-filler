package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.AdminUserEntity
import bg.taxfiller.security.Role
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Account reads and changes the admin API and the seeding of staff accounts need. */
@Repository
class AdminUserRepository(
    private val jdbc: JdbcClient,
) {
    fun findByEmail(email: String): AdminUserEntity? =
        jdbc
            .sql("$SELECT where lower(u.email) = lower(?) and u.status <> 'deleted'")
            .param(email.trim())
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    fun findById(id: UUID): AdminUserEntity? =
        jdbc
            .sql("$SELECT where u.id = ? and u.status <> 'deleted'")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    fun roles(id: UUID): Set<Role> =
        jdbc
            .sql("select role from role_assignment where user_id = ?")
            .param(id)
            .query(String::class.java)
            .list()
            .map { Role.valueOf(it) }
            .toSet()

    /**
     * Makes [roles] the complete set of roles of the account, recomputes its tier from them (AC02) and gives a new
     * accountant their own workspace (AC03).
     */
    fun replaceRoles(
        id: UUID,
        roles: Set<Role>,
    ) {
        val keep = roles.map { it.name }.toTypedArray()
        jdbc.sql("delete from role_assignment where user_id = ? and not (role = any (?))").params(id, keep).update()
        roles.forEach {
            jdbc.sql("insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing").params(id, it.name).update()
        }
        jdbc.sql(AccountTierRepository.SYNC_SQL).param(id).update()
        jdbc.sql(WorkspaceRepository.ENSURE_OWN_SQL).param(id).update()
    }

    fun lock(id: UUID) {
        jdbc.sql("update app_user set status = 'locked', updated_at = now() where id = ?").param(id).update()
    }

    /** Clears a manual or automatic lock; an account waiting for deletion keeps that status. */
    fun unlock(id: UUID) {
        jdbc
            .sql(
                """
                update app_user
                   set status = case when status = 'locked' then 'active' else status end,
                       locked_until = null, failed_logins = 0, updated_at = now()
                 where id = ?
                """.trimIndent(),
            ).param(id)
            .update()
    }

    fun recordSignIn(
        id: UUID,
        at: Instant,
    ) {
        jdbc.sql("update app_user set last_sign_in_at = ? where id = ?").params(OffsetDateTime.ofInstant(at, ZoneOffset.UTC), id).update()
    }

    fun setPassword(
        id: UUID,
        hash: String,
    ) {
        jdbc
            .sql("update app_user set password_hash = ?, email_verified = true, failed_logins = 0, locked_until = null where id = ?")
            .params(hash, id)
            .update()
    }

    private fun map(rs: ResultSet) =
        AdminUserEntity(
            id = rs.getObject("id", UUID::class.java),
            email = rs.getString("email"),
            emailVerified = rs.getBoolean("email_verified"),
            status = rs.getString("status"),
            lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            lastSignInAt = rs.getTimestamp("last_sign_in_at")?.toInstant(),
            mfaEnabled = rs.getBoolean("mfa_enabled"),
            passwordSet = rs.getBoolean("password_set"),
            googleLinked = rs.getBoolean("google_linked"),
        )

    private companion object {
        const val SELECT =
            "select u.id, u.email, u.email_verified, u.status, u.locked_until, u.created_at, u.last_sign_in_at, " +
                "coalesce(t.confirmed, false) as mfa_enabled, u.password_hash like '\$argon2%' as password_set, " +
                "exists (select 1 from external_identity e where e.user_id = u.id and e.provider = 'google') as google_linked " +
                "from app_user u left join user_totp t on t.user_id = u.id "
    }
}
