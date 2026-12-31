package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.NO_PASSWORD
import bg.taxfiller.identity.model.TokenTimes
import bg.taxfiller.identity.model.UserRecord
import bg.taxfiller.security.Role
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

@Repository
class UserRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(
        id: UUID,
        email: String,
        passwordHash: String,
    ) {
        jdbc
            .sql("insert into app_user (id, email, password_hash) values (?, ?, ?)")
            .params(id, email, passwordHash)
            .update()
        jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(id, Role.TAX_USER.name).update()
        jdbc.sql(JdbcTaxpayerRepository.INSERT_SELF_SQL).params(id, id).update()
    }

    /**
     * An account made through an outside sign-in (GS05): the address counts as verified (the provider verified it) and
     * there is no password ([NO_PASSWORD] never matches). False when the address is taken, also by a concurrent insert.
     */
    fun insertWithoutPassword(
        id: UUID,
        email: String,
    ): Boolean {
        val created =
            jdbc
                .sql("insert into app_user (id, email, email_verified, password_hash) values (?, ?, true, ?) on conflict do nothing")
                .params(id, email, NO_PASSWORD)
                .update() == 1
        if (created) {
            jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(id, Role.TAX_USER.name).update()
            jdbc.sql(JdbcTaxpayerRepository.INSERT_SELF_SQL).params(id, id).update()
        }
        return created
    }

    fun findByEmail(email: String): UserRecord? =
        jdbc
            .sql("select * from app_user where lower(email) = lower(?) and status <> 'deleted'")
            .param(email)
            .query(::map)
            .optional()
            .orElse(null)

    /**
     * As [findByEmail], the row locked until the transaction ends (V49): a sign-up with a known address and the deletion of
     * accounts that were never confirmed wait for each other. When the deletion was first, the address is free: null.
     */
    fun findByEmailForUpdate(email: String): UserRecord? =
        jdbc
            .sql("select * from app_user where lower(email) = lower(?) and status <> 'deleted' for update")
            .param(email)
            .query(::map)
            .optional()
            .orElse(null)

    /** Locks an account that still has to confirm its address; false when it is gone or confirmed meanwhile. */
    fun lockUnconfirmed(id: UUID): Boolean =
        jdbc
            .sql("select id from app_user where id = ? and status <> 'deleted' and not email_verified for update")
            .param(id)
            .query(UUID::class.java)
            .optional()
            .isPresent

    fun findById(id: UUID): UserRecord? =
        jdbc
            .sql("select * from app_user where id = ? and status <> 'deleted'")
            .param(id)
            .query(::map)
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

    /** The account tier code (AC02, V19): `personal` or `accountant`; null for an unknown account. */
    fun tier(id: UUID): String? =
        jdbc
            .sql("select tier from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .optional()
            .orElse(null)

    fun grantRole(
        id: UUID,
        role: Role,
    ) {
        jdbc
            .sql("insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing")
            .params(id, role.name)
            .update()
    }

    /** True when this call verified the address, false when it already was, or the account is deleted. */
    fun markVerified(id: UUID): Boolean =
        jdbc
            .sql(
                "update app_user set email_verified = true, updated_at = now() where id = ? and not email_verified and status <> 'deleted'",
            ).param(id)
            .update() == 1

    fun recordFailedLogin(
        id: UUID,
        lockAfter: Int,
        lockFor: Duration,
    ) {
        jdbc
            .sql(
                """
                update app_user
                   set failed_logins = failed_logins + 1,
                       locked_until = case when failed_logins + 1 >= ? then now() + (? * interval '1 second') else locked_until end,
                       updated_at = now()
                 where id = ?
                """.trimIndent(),
            ).params(lockAfter, lockFor.seconds, id)
            .update()
    }

    fun resetFailedLogins(id: UUID) {
        jdbc.sql("update app_user set failed_logins = 0, locked_until = null where id = ? and failed_logins <> 0").param(id).update()
    }

    /** Replaces the password hash; used by the password reset. */
    fun updatePasswordHash(
        id: UUID,
        passwordHash: String,
    ) {
        jdbc.sql("update app_user set password_hash = ?, updated_at = now() where id = ?").params(passwordHash, id).update()
    }

    /**
     * Gives the account a new address, verified (the link to it was opened, G17a). Throws [DuplicateKeyException] when
     * another account has the address meanwhile; false when the account is gone.
     */
    fun changeEmail(
        id: UUID,
        email: String,
    ): Boolean =
        jdbc
            .sql("update app_user set email = ?, email_verified = true, updated_at = now() where id = ? and status <> 'deleted'")
            .params(email, id)
            .update() == 1

    fun saveToken(
        tokenHash: String,
        userId: UUID,
        purpose: String,
        times: TokenTimes,
    ) {
        jdbc
            .sql("insert into one_time_token (token_hash, user_id, purpose, expires_at, created_at) values (?, ?, ?, ?, ?)")
            .params(
                tokenHash,
                userId,
                purpose,
                OffsetDateTime.ofInstant(times.expiresAt, ZoneOffset.UTC),
                OffsetDateTime.ofInstant(times.createdAt, ZoneOffset.UTC),
            ).update()
    }

    /** How many links of this purpose were issued to the account since [since]; used for the resend limits. */
    fun tokensIssuedSince(
        userId: UUID,
        purpose: String,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from one_time_token where user_id = ? and purpose = ? and created_at > ?")
            .params(userId, purpose, OffsetDateTime.ofInstant(since, ZoneOffset.UTC))
            .query(Int::class.java)
            .single()

    /** The owner of an open token (unused, not expired), without using it; null otherwise. */
    fun openTokenOwner(
        tokenHash: String,
        purpose: String,
    ): UUID? =
        jdbc
            .sql("select user_id from one_time_token where token_hash = ? and purpose = ? and used_at is null and expires_at > now()")
            .params(tokenHash, purpose)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    /** Marks the token used and returns its owner, or null if it is unknown, expired or already used. */
    fun consumeToken(
        tokenHash: String,
        purpose: String,
    ): UUID? =
        jdbc
            .sql(
                """
                update one_time_token set used_at = now()
                 where token_hash = ? and purpose = ? and used_at is null and expires_at > now()
                returning user_id
                """.trimIndent(),
            ).params(tokenHash, purpose)
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    private fun map(
        rs: java.sql.ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = UserRecord(
        id = rs.getObject("id", UUID::class.java),
        email = rs.getString("email"),
        emailVerified = rs.getBoolean("email_verified"),
        passwordHash = rs.getString("password_hash"),
        status = rs.getString("status"),
        failedLogins = rs.getInt("failed_logins"),
        lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
    )
}
