package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.EmailChangeEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

/** The pending e-mail changes (G17a, V25). Only the SHA-256 of a link token is stored. */
@Repository
class EmailChangeRepository(
    private val jdbc: JdbcClient,
) {
    /** A new pending change of [entity]'s account, reachable by [tokenHash] until its expiry. */
    fun insert(
        entity: EmailChangeEntity,
        tokenHash: String,
        createdAt: Instant,
    ) {
        jdbc
            .sql("insert into email_change (id, user_id, new_email, token_hash, created_at, expires_at) values (?, ?, ?, ?, ?, ?)")
            .params(entity.id, entity.userId, entity.newEmail, tokenHash, utc(createdAt), utc(entity.expiresAt))
            .update()
    }

    /** Ends every still-open change of the account, so only the newest link works. */
    fun endOpen(
        userId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update email_change set ended_at = ? where user_id = ? and confirmed_at is null and ended_at is null")
            .params(utc(at), userId)
            .update()
    }

    /** How many changes the account asked for since [since] (its own limit). */
    fun requestsSince(
        userId: UUID,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from email_change where user_id = ? and created_at > ?")
            .params(userId, utc(since))
            .query(Int::class.java)
            .single()

    /** How many changes to [email] any account asked for since [since] (so nobody floods one inbox). */
    fun requestsToAddressSince(
        email: String,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from email_change where lower(new_email) = lower(?) and created_at > ?")
            .params(email, utc(since))
            .query(Int::class.java)
            .single()

    /** The open change of [userId] behind [tokenHash] at [now]; null when unknown, another account's, ended or expired. */
    fun findOpen(
        userId: UUID,
        tokenHash: String,
        now: Instant,
    ): EmailChangeEntity? =
        jdbc
            .sql(
                """
                select id, user_id, new_email, expires_at from email_change
                 where token_hash = ? and user_id = ? and confirmed_at is null and ended_at is null and expires_at > ?
                """.trimIndent(),
            ).params(tokenHash, userId, utc(now))
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Marks the change confirmed; false when it was confirmed or ended meanwhile (it works once). */
    fun markConfirmed(
        id: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update email_change set confirmed_at = ? where id = ? and confirmed_at is null and ended_at is null")
            .params(utc(at), id)
            .update() == 1

    /** Removes changes made before [before], whatever became of them, so no address is kept longer than needed. */
    fun purgeBefore(before: Instant) {
        jdbc.sql("delete from email_change where created_at < ?").param(utc(before)).update()
    }

    private fun map(rs: ResultSet) =
        EmailChangeEntity(
            id = rs.getObject("id", UUID::class.java),
            userId = rs.getObject("user_id", UUID::class.java),
            newEmail = rs.getString("new_email"),
            expiresAt = rs.getTimestamp("expires_at").toInstant(),
        )
}
