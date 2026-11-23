package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

/** Reset tokens (rows of `one_time_token` with purpose `reset_password`) and the request counters. Times come from the caller's clock. */
@Repository
class PasswordResetRepository(
    private val jdbc: JdbcClient,
) {
    /** Marks every still-open reset token of the user as used, so only the newest link works. */
    fun invalidateOpen(
        userId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update one_time_token set used_at = ? where user_id = ? and purpose = ? and used_at is null")
            .params(utc(at), userId, PURPOSE)
            .update()
    }

    fun save(
        tokenHash: String,
        userId: UUID,
        createdAt: Instant,
        expiresAt: Instant,
    ) {
        jdbc
            .sql("insert into one_time_token (token_hash, user_id, purpose, expires_at, created_at) values (?, ?, ?, ?, ?)")
            .params(tokenHash, userId, PURPOSE, utc(expiresAt), utc(createdAt))
            .update()
    }

    /** Marks the token used and returns its owner; null when it is unknown, used or expired at [now]. Atomic: it works once. */
    fun consume(
        tokenHash: String,
        now: Instant,
    ): UUID? =
        jdbc
            .sql(
                """
                update one_time_token set used_at = ?
                 where token_hash = ? and purpose = ? and used_at is null and expires_at > ?
                returning user_id
                """.trimIndent(),
            ).params(utc(now), tokenHash, PURPOSE, utc(now))
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    fun hitsSince(
        scope: String,
        keyHash: String,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from rate_limit_hit where scope = ? and key_hash = ? and hit_at > ?")
            .params(scope, keyHash, utc(since))
            .query(Int::class.java)
            .single()

    fun recordHit(
        scope: String,
        keyHash: String,
        at: Instant,
    ) {
        jdbc.sql("insert into rate_limit_hit (scope, key_hash, hit_at) values (?, ?, ?)").params(scope, keyHash, utc(at)).update()
    }

    /** Drops counters older than [before]; called on every request so the table stays small. */
    fun purgeHitsBefore(before: Instant) {
        jdbc.sql("delete from rate_limit_hit where hit_at < ?").param(utc(before)).update()
    }

    companion object {
        const val PURPOSE = "reset_password"
    }
}
