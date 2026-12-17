package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.AccountTier
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

/**
 * The account tier (AC02, column `app_user.tier`, V19) and what decides whether an accountant may go back to personal.
 * The tier is derived: [SYNC_SQL] sets it from the verified profile and the ACCOUNTANT role, and runs after every change
 * of either (the roles are only ever changed through [AdminUserRepository.replaceRoles], which runs it).
 */
@Repository
class AccountTierRepository(
    private val jdbc: JdbcClient,
) {
    fun tierOf(userId: UUID): AccountTier =
        AccountTier.of(
            jdbc
                .sql("select tier from app_user where id = ?")
                .param(userId)
                .query(String::class.java)
                .optional()
                .orElse(null),
        )

    /** Grants clients gave this person as their accountant (not to a firm) that are still running at [now]. */
    fun hasActiveHeldGrants(
        userId: UUID,
        now: Instant,
    ): Boolean =
        jdbc
            .sql(
                "select exists (select 1 from delegation_grant where accountant_user_id = ? and grantee_kind = 'accountant' " +
                    "and status = 'active' and expires_at > ?)",
            ).params(userId, pgTime(now))
            .query(Boolean::class.java)
            .single()

    /** Whether the person is an active partner of any firm. */
    fun isActivePartner(userId: UUID): Boolean =
        jdbc
            .sql("select exists (select 1 from membership where user_id = ? and status = 'active' and 'partner' = any(roles))")
            .param(userId)
            .query(Boolean::class.java)
            .single()

    companion object {
        /** Recomputes the tier of one account (parameter: its id). */
        const val SYNC_SQL =
            "update app_user u set tier = case when " +
                "exists (select 1 from accountant_profile p where p.user_id = u.id and p.status = 'verified') and " +
                "exists (select 1 from role_assignment r where r.user_id = u.id and r.role = 'ACCOUNTANT') " +
                "then 'accountant' else 'personal' end where u.id = ?"
    }
}
