package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.ReauthAttempt
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * Re-authentication attempts of an account owner (`account_reauthentication`, V14): the ticket (SHA-256 only), the session
 * it was asked from, and the proof once the linked Google account signed in again. Every time is passed in (injected clock).
 */
@Repository
class ReauthenticationRepository(
    private val jdbc: JdbcClient,
) {
    /** Ends every open attempt of the account for [purpose] (a new start replaces them) and drops rows older than [before]. */
    fun replaceOpen(
        userId: UUID,
        purpose: String,
        now: Instant,
        before: Instant,
    ) {
        jdbc
            .sql("update account_reauthentication set used_at = ? where user_id = ? and purpose = ? and used_at is null")
            .params(Timestamp.from(now), userId, purpose)
            .update()
        jdbc
            .sql("delete from account_reauthentication where user_id = ? and created_at < ?")
            .params(userId, Timestamp.from(before))
            .update()
    }

    fun insert(attempt: ReauthAttempt) {
        jdbc
            .sql(
                """
                insert into account_reauthentication (id, user_id, purpose, session_id, ticket_hash, ticket_expires_at, created_at)
                values (?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                attempt.id,
                attempt.userId,
                attempt.purpose,
                attempt.sessionId,
                attempt.ticketHash,
                Timestamp.from(attempt.ticketExpiresAt),
                Timestamp.from(attempt.createdAt),
            ).update()
    }

    /** The account whose ticket [ticketHash] is still open (not redeemed, not run out, not replaced); nothing is used up. */
    fun openTicketOwner(
        ticketHash: String,
        now: Instant,
    ): UUID? =
        jdbc
            .sql(
                """
                select user_id from account_reauthentication
                 where ticket_hash = ? and ticket_used_at is null and used_at is null and ticket_expires_at > ?
                """.trimIndent(),
            ).params(ticketHash, Timestamp.from(now))
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    /** Uses the ticket up; the attempt id and its account, or null when it was not open (a race redeems once). */
    fun redeemTicket(
        ticketHash: String,
        now: Instant,
    ): Pair<UUID, UUID>? =
        jdbc
            .sql(
                """
                update account_reauthentication set ticket_used_at = ?
                 where ticket_hash = ? and ticket_used_at is null and used_at is null and ticket_expires_at > ?
                returning id, user_id
                """.trimIndent(),
            ).params(Timestamp.from(now), ticketHash, Timestamp.from(now))
            .query { rs: ResultSet, _: Int -> rs.getObject("id", UUID::class.java) to rs.getObject("user_id", UUID::class.java) }
            .optional()
            .orElse(null)

    /**
     * Records the proof of a redeemed attempt; the session it was asked from, or null when it is not redeemed, already proven
     * or replaced.
     */
    fun prove(
        attemptId: UUID,
        userId: UUID,
        now: Instant,
        until: Instant,
    ): String? =
        jdbc
            .sql(
                """
                update account_reauthentication set proven_at = ?, proof_expires_at = ?
                 where id = ? and user_id = ? and ticket_used_at is not null and proven_at is null and used_at is null
                returning session_id
                """.trimIndent(),
            ).params(Timestamp.from(now), Timestamp.from(until), attemptId, userId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    /** Takes a live proof of [userId] for [purpose] made from [sessionId], once; false when there is none. */
    fun consumeProof(
        userId: UUID,
        sessionId: String,
        purpose: String,
        now: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update account_reauthentication set used_at = ?
                 where user_id = ? and session_id = ? and purpose = ? and proven_at is not null and used_at is null
                   and proof_expires_at > ?
                """.trimIndent(),
            ).params(Timestamp.from(now), userId, sessionId, purpose, Timestamp.from(now))
            .update() >= 1
}
