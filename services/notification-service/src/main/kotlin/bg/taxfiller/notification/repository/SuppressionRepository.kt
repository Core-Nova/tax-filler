package bg.taxfiller.notification.repository

import bg.taxfiller.notification.model.EmailEventType
import bg.taxfiller.notification.model.SuppressionReason
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The suppression list and the provider event ids seen. Holds keyed address hashes only, never an address. */
interface SuppressionRepository {
    /** Why the hashed address is on the list; null when it is not. */
    fun reasonOf(addressHash: String): SuppressionReason?

    /** True the first time the provider's event id is seen; false for a repeat. */
    fun markEventSeen(
        eventId: String,
        type: EmailEventType,
        at: Instant,
    ): Boolean

    /** Puts the hashed address on the list; a hard bounce is never downgraded to a complaint. */
    fun suppress(
        addressHash: String,
        reason: SuppressionReason,
        userId: UUID?,
        at: Instant,
    )
}

class JdbcSuppressionRepository(
    private val jdbc: JdbcClient,
) : SuppressionRepository {
    override fun reasonOf(addressHash: String): SuppressionReason? =
        jdbc
            .sql("select reason from email_suppression where address_hash = ?")
            .param(addressHash)
            .query(String::class.java)
            .optional()
            .map { SuppressionReason.fromCode(it) }
            .orElse(null)

    override fun markEventSeen(
        eventId: String,
        type: EmailEventType,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into email_event (event_id, type, received_at) values (?, ?, ?) on conflict do nothing")
            .params(eventId, type.code, utc(at))
            .update() == 1

    override fun suppress(
        addressHash: String,
        reason: SuppressionReason,
        userId: UUID?,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into email_suppression (address_hash, reason, user_id, created_at, updated_at)
                values (?, ?, ?, ?, ?)
                on conflict (address_hash) do update set
                    reason = case when email_suppression.reason = 'hard_bounce' then 'hard_bounce' else excluded.reason end,
                    user_id = coalesce(email_suppression.user_id, excluded.user_id),
                    updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(addressHash, reason.code, userId, utc(at), utc(at))
            .update()
    }

    private fun utc(instant: Instant): OffsetDateTime = OffsetDateTime.ofInstant(instant, ZoneOffset.UTC)
}
