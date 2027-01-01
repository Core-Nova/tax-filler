package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.PhoneVerificationEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The codes sent to verify a number (AF21, V26): keyed hashes and times, never a number or a code. */
@Repository
class PhoneVerificationRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(entity: PhoneVerificationEntity) {
        jdbc
            .sql(
                "insert into phone_verification (id, user_id, phone_index, code_hash, created_at, expires_at) values (?, ?, ?, ?, ?, ?)",
            ).params(entity.id, entity.userId, entity.phoneIndex, entity.codeHash, utc(entity.createdAt), utc(entity.expiresAt))
            .update()
    }

    /** Ends every open code of the account: only the newest works, and none after the number changed or went. */
    fun endOpen(
        userId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update phone_verification set ended_at = ? where user_id = ? and used_at is null and ended_at is null")
            .params(utc(at), userId)
            .update()
    }

    /** The account's open code at [now]: not used, ended or expired. */
    fun findOpen(
        userId: UUID,
        now: Instant,
    ): PhoneVerificationEntity? =
        jdbc
            .sql(
                """
                select id, user_id, phone_index, code_hash, created_at, expires_at from phone_verification
                 where user_id = ? and used_at is null and ended_at is null and expires_at > ?
                 order by created_at desc limit 1
                """.trimIndent(),
            ).params(userId, utc(now))
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /**
     * Takes one attempt of the open code [id] before it is compared, so parallel guesses cannot go past [maxAttempts];
     * answers the attempts used including this one, or null when the code is no longer open or has none left.
     */
    fun takeAttempt(
        id: UUID,
        maxAttempts: Int,
    ): Int? =
        jdbc
            .sql(
                """
                update phone_verification set attempts = attempts + 1
                 where id = ? and attempts < ? and used_at is null and ended_at is null
                returning attempts
                """.trimIndent(),
            ).params(id, maxAttempts)
            .query(Int::class.java)
            .optional()
            .orElse(null)

    /** Uses the code once; false when another request used or ended it first. */
    fun markUsed(
        id: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update phone_verification set used_at = ? where id = ? and used_at is null and ended_at is null")
            .params(utc(at), id)
            .update() == 1

    fun end(
        id: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update phone_verification set ended_at = ? where id = ? and ended_at is null")
            .params(utc(at), id)
            .update()
    }

    /** How many codes the account was sent since [since]. */
    fun sentToAccountSince(
        userId: UUID,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from phone_verification where user_id = ? and created_at > ?")
            .params(userId, utc(since))
            .query(Int::class.java)
            .single()

    /** How many codes any account had sent to the number behind [phoneIndex] since [since]. */
    fun sentToNumberSince(
        phoneIndex: String,
        since: Instant,
    ): Int =
        jdbc
            .sql("select count(*) from phone_verification where phone_index = ? and created_at > ?")
            .params(phoneIndex, utc(since))
            .query(Int::class.java)
            .single()

    /** When the account was last sent a code; null when never (or purged). */
    fun lastSentAt(userId: UUID): Instant? =
        jdbc
            .sql("select max(created_at) from phone_verification where user_id = ?")
            .param(userId)
            .query { rs: ResultSet, _: Int -> rs.getTimestamp(1)?.toInstant() }
            // not single(): it refuses a null value (Spring 6.2), and max() of no rows is one
            .optional()
            .orElse(null)

    fun purgeBefore(at: Instant) {
        jdbc.sql("delete from phone_verification where created_at < ?").param(utc(at)).update()
    }

    private fun map(rs: ResultSet) =
        PhoneVerificationEntity(
            id = rs.getObject("id", UUID::class.java),
            userId = rs.getObject("user_id", UUID::class.java),
            phoneIndex = rs.getString("phone_index"),
            codeHash = rs.getString("code_hash"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            expiresAt = rs.getTimestamp("expires_at").toInstant(),
        )

    private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)
}
