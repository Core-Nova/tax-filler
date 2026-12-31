package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/**
 * V49: which accounts never confirmed their address and may go ([DUE]). Never one that confirmed an address or signed in, was
 * locked by staff, holds a staff role, is or was a member of a firm, gave or holds a grant, keeps clients in its workspace,
 * has an open invitation to its address, or a confirmation link that can still be used.
 */
@Repository
class UnconfirmedAccountRepository(
    private val jdbc: JdbcClient,
) {
    /** Up to [limit] accounts made at or before [createdBefore] that are due at [now], oldest first. */
    fun due(
        createdBefore: Instant,
        now: Instant,
        limit: Int,
    ): List<UUID> =
        jdbc
            .sql("select u.id from app_user u where $DUE order by u.created_at, u.id limit :limit")
            .param("before", pgTime(createdBefore))
            .param("now", pgTime(now))
            .param("limit", limit)
            .query { rs: ResultSet, _: Int -> rs.getObject("id", UUID::class.java) }
            .list()

    /**
     * Locks the account for this transaction and says whether it is still due. Two statements on purpose: a new sign-up or a
     * resend holds the row until it commits, so the check after the lock sees the link it made. False when somebody else
     * holds the row now (they are using the account; the next run looks again).
     */
    fun lockDue(
        userId: UUID,
        createdBefore: Instant,
        now: Instant,
    ): Boolean =
        locked(userId) &&
            jdbc
                .sql("select u.id from app_user u where u.id = :id and $DUE")
                .param("id", userId)
                .param("before", pgTime(createdBefore))
                .param("now", pgTime(now))
                .query { rs: ResultSet, _: Int -> rs.getObject("id", UUID::class.java) }
                .optional()
                .isPresent

    private fun locked(userId: UUID): Boolean =
        jdbc
            .sql("select id from app_user where id = ? for update skip locked")
            .param(userId)
            .query { rs: ResultSet, _: Int -> rs.getObject("id", UUID::class.java) }
            .optional()
            .isPresent

    private companion object {
        /** SHA-256 of the normalized address, as `EmailHashes` makes it for every invitation table. */
        const val EMAIL_HASH = "encode(sha256(convert_to(lower(trim(u.email)), 'UTF8')), 'hex')"

        const val CONFIRMED_OR_SIGNED_IN =
            "u.email_verified or u.last_sign_in_at is not null " +
                "or exists (select 1 from one_time_token t " +
                "where t.user_id = u.id and t.purpose = 'verify_email' and t.used_at is not null) " +
                "or exists (select 1 from oauth2_authorization a where a.principal_name = u.id::text) " +
                "or exists (select 1 from external_identity e where e.user_id = u.id)"

        /** An hour beyond the link's end, so a confirmation made in its last moment has always been committed. */
        const val OPEN_LINK =
            "exists (select 1 from one_time_token t where t.user_id = u.id and t.purpose = 'verify_email' " +
                "and t.used_at is null and t.expires_at > cast(:now as timestamptz) - interval '1 hour')"

        const val IN_A_FIRM_OR_GRANT =
            "exists (select 1 from membership m where m.user_id = u.id) " +
                "or exists (select 1 from delegation_grant g where g.client_user_id = u.id or g.accountant_user_id = u.id)"

        val INVITED =
            listOf(
                "firm_invitation" to "email_hash",
                "contact_invitation" to "email_hash",
                "client_claim" to "email_hash",
                "delegation_invitation" to "accountant_email_hash",
            ).joinToString(" or ") { (table, column) ->
                "exists (select 1 from $table i where i.$column = $EMAIL_HASH and i.status = 'open' and i.expires_at > :now)"
            }

        val DUE =
            "u.status = 'active' and u.created_at <= :before and not ($CONFIRMED_OR_SIGNED_IN) and not $OPEN_LINK " +
                "and not ${PurgeConditions.STAFF} and not ($IN_A_FIRM_OR_GRANT) and not ${PurgeConditions.WORKSPACE_CLIENTS} " +
                "and not ($INVITED)"
    }
}
