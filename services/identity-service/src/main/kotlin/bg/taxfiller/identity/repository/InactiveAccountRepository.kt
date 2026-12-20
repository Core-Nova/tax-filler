package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.InactiveAccountEntity
import bg.taxfiller.identity.model.PurgeHold
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * V17: which accounts are unused (`inactivity_warning`). An account's last activity is the latest of
 * `app_user.inactivity_since` (creation, or the V28 migration for older accounts), `last_sign_in_at` and the last refresh of
 * any of its sessions. Only accounts that may be purged are ever chosen ([ELIGIBLE]): active, verified address, no staff
 * role, no active firm membership, no unclaimed managed client in the own workspace; so held accounts never fill a batch.
 */
@Repository
class InactiveAccountRepository(
    private val jdbc: JdbcClient,
) {
    /** Up to [limit] accounts last active at or before [activeBefore] that have no open warning, in id order. */
    fun toWarn(
        activeBefore: Instant,
        limit: Int,
    ): List<InactiveAccountEntity> =
        jdbc
            .sql(
                """
                select u.id, u.email, $ACTIVITY as last_activity
                  from app_user u
                 where $ELIGIBLE
                   and $ACTIVITY <= ?
                   and not exists (select 1 from inactivity_warning w where w.user_id = u.id)
                 order by u.id
                 limit ?
                """.trimIndent(),
            ).params(Timestamp.from(activeBefore), limit)
            .query { rs: ResultSet, _: Int ->
                InactiveAccountEntity(
                    rs.getObject("id", UUID::class.java),
                    rs.getString("email"),
                    rs.getTimestamp("last_activity").toInstant(),
                )
            }.list()

    /** Records the warning of [userId]; false when another run already warned the account. */
    fun claimWarning(
        userId: UUID,
        warnedAt: Instant,
        deleteAfter: Instant,
    ): Boolean =
        jdbc
            .sql("insert into inactivity_warning (user_id, warned_at, delete_after) values (?, ?, ?) on conflict do nothing")
            .params(userId, Timestamp.from(warnedAt), Timestamp.from(deleteAfter))
            .update() == 1

    /** Ends the warnings of accounts used since they were warned, or that may no longer be purged; answers how many. */
    fun cancelResumed(): Int =
        jdbc
            .sql(
                """
                delete from inactivity_warning w
                 using app_user u
                 where u.id = w.user_id
                   and ($ACTIVITY > w.warned_at or not ($ELIGIBLE))
                """.trimIndent(),
            ).update()

    /** Up to [limit] warned accounts whose deletion time has come and that stayed unused since [cutoff], oldest first. */
    fun dueForDeletion(
        now: Instant,
        cutoff: Instant,
        limit: Int,
    ): List<UUID> =
        jdbc
            .sql(
                """
                select w.user_id
                  from inactivity_warning w
                  join app_user u on u.id = w.user_id
                 where $DUE
                 order by w.delete_after, w.user_id
                 limit ?
                """.trimIndent(),
            ).params(Timestamp.from(now), Timestamp.from(cutoff), limit)
            .query { rs: ResultSet, _: Int -> rs.getObject("user_id", UUID::class.java) }
            .list()

    /**
     * Locks the warning of [userId] for this transaction when it is still due (checked again under the lock: a sign-in or a
     * new firm membership since the list was read keeps the account); false when it is not, or another replica holds it.
     */
    fun lockDue(
        userId: UUID,
        now: Instant,
        cutoff: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                select w.user_id
                  from inactivity_warning w
                  join app_user u on u.id = w.user_id
                 where w.user_id = ? and $DUE
                   for update of w, u skip locked
                """.trimIndent(),
            ).params(userId, Timestamp.from(now), Timestamp.from(cutoff))
            .query { rs: ResultSet, _: Int -> rs.getObject("user_id", UUID::class.java) }
            .optional()
            .isPresent

    /** How many accounts unused since [cutoff] are kept, and why (an account may count under several reasons). */
    fun heldCounts(cutoff: Instant): Map<PurgeHold, Long> =
        jdbc
            .sql(
                """
                select count(*) filter (where $STAFF) as staff,
                       count(*) filter (where $FIRM_MEMBER) as firm_member,
                       count(*) filter (where $WORKSPACE_CLIENTS) as workspace_clients,
                       count(*) filter (where u.status = 'active' and not u.email_verified) as unverified,
                       count(*) filter (where u.status = 'locked') as locked
                  from app_user u
                 where u.status <> 'deleted' and $ACTIVITY <= ?
                """.trimIndent(),
            ).param(Timestamp.from(cutoff))
            .query { rs: ResultSet, _: Int -> PurgeHold.entries.associateWith { rs.getLong(it.tag) } }
            .single()

    private companion object {
        /** The latest sign of use: creation (or the V28 migration), the last sign-in, the last refresh of a session. */
        const val ACTIVITY =
            "greatest(u.inactivity_since, u.last_sign_in_at, " +
                "(select max(s.last_seen_at) from authorization_session s " +
                "join oauth2_authorization a on a.id = s.authorization_id where a.principal_name = u.id::text))"

        const val STAFF =
            "exists (select 1 from role_assignment r where r.user_id = u.id and r.role in ('SUPPORT', 'ADMIN', 'ANALYST'))"

        const val FIRM_MEMBER = "exists (select 1 from membership m where m.user_id = u.id and m.status = 'active')"

        const val WORKSPACE_CLIENTS =
            "exists (select 1 from taxpayer t join workspace_member wm on wm.workspace_id = t.workspace_id " +
                "where wm.user_id = u.id and wm.role = 'owner' and t.kind = 'managed')"

        /** An account the purge may warn and delete. */
        const val ELIGIBLE =
            "u.status = 'active' and u.email_verified and not $STAFF and not $FIRM_MEMBER and not $WORKSPACE_CLIENTS"

        /** A warning whose time has come (`?` now), of an account unused since it was warned and since the cutoff (`?`). */
        const val DUE =
            "w.delete_after <= ? and $ACTIVITY <= w.warned_at and $ACTIVITY <= ? and $ELIGIBLE"
    }
}
