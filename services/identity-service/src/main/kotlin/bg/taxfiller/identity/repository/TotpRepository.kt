package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.RecoveryCodeEntity
import bg.taxfiller.identity.entity.TotpEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

private fun Instant.utc(): OffsetDateTime = OffsetDateTime.ofInstant(this, ZoneOffset.UTC)

/** Reads and writes the TOTP secret of an account and its attempt counters. */
@Repository
class TotpRepository(
    private val jdbc: JdbcClient,
) {
    fun find(userId: UUID): TotpEntity? =
        jdbc
            .sql("select * from user_totp where user_id = ?")
            .param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Stores a not yet confirmed secret; an already confirmed one is never overwritten. */
    fun insertPending(
        userId: UUID,
        secretCipher: String,
        now: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into user_totp (user_id, secret_cipher, created_at) values (?, ?, ?)
                on conflict (user_id) do update
                   set secret_cipher = excluded.secret_cipher, confirmed = false, last_step = null,
                       failed_attempts = 0, locked_until = null, created_at = excluded.created_at
                 where user_totp.confirmed = false
                """.trimIndent(),
            ).params(userId, secretCipher, now.utc())
            .update()
    }

    fun confirm(
        userId: UUID,
        now: Instant,
    ) {
        jdbc.sql("update user_totp set confirmed = true, confirmed_at = ? where user_id = ?").params(now.utc(), userId).update()
    }

    /** Moves the last accepted step forward; false when [step] is not newer, which means the code was used before. */
    fun advanceStep(
        userId: UUID,
        step: Long,
    ): Boolean =
        jdbc
            .sql("update user_totp set last_step = ? where user_id = ? and (last_step is null or last_step < ?)")
            .params(step, userId, step)
            .update() == 1

    /** Counts a wrong code; after [max] in a row the account is locked out of code checks for [lockFor]. */
    fun registerFailure(
        userId: UUID,
        now: Instant,
        max: Int,
        lockFor: Duration,
    ) {
        jdbc
            .sql(
                """
                update user_totp
                   set locked_until = case when failed_attempts + 1 >= ? then ? else locked_until end,
                       failed_attempts = case when failed_attempts + 1 >= ? then 0 else failed_attempts + 1 end
                 where user_id = ?
                """.trimIndent(),
            ).params(max, now.plus(lockFor).utc(), max, userId)
            .update()
    }

    fun resetFailures(userId: UUID) {
        jdbc.sql("update user_totp set failed_attempts = 0, locked_until = null where user_id = ?").param(userId).update()
    }

    fun unusedRecoveryCodes(userId: UUID): List<RecoveryCodeEntity> =
        jdbc
            .sql("select id, user_id, code_hash from recovery_code where user_id = ? and used_at is null")
            .param(userId)
            .query { rs: ResultSet, _: Int ->
                RecoveryCodeEntity(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("user_id", UUID::class.java),
                    rs.getString("code_hash"),
                )
            }.list()

    /** Replaces every recovery code of the account with the given hashes. */
    fun replaceRecoveryCodes(
        userId: UUID,
        hashes: List<String>,
        now: Instant,
    ) {
        jdbc.sql("delete from recovery_code where user_id = ?").param(userId).update()
        hashes.forEach {
            jdbc
                .sql("insert into recovery_code (id, user_id, code_hash, created_at) values (?, ?, ?, ?)")
                .params(UUID.randomUUID(), userId, it, now.utc())
                .update()
        }
    }

    /** Marks a recovery code used; false when someone else used it first. */
    fun consumeRecoveryCode(
        id: UUID,
        now: Instant,
    ): Boolean = jdbc.sql("update recovery_code set used_at = ? where id = ? and used_at is null").params(now.utc(), id).update() == 1

    private fun map(rs: ResultSet) =
        TotpEntity(
            userId = rs.getObject("user_id", UUID::class.java),
            secretCipher = rs.getString("secret_cipher"),
            confirmed = rs.getBoolean("confirmed"),
            lastStep = rs.getLong("last_step").takeUnless { rs.wasNull() },
            failedAttempts = rs.getInt("failed_attempts"),
            lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
        )
}
