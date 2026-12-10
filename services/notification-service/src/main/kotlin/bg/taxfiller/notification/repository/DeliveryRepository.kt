package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.DeliveryEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** How a delivery attempt ended, as stored: codes only. */
data class DeliveryUpdate(
    val status: String,
    val dueAt: Instant?,
    val providerId: String?,
    val failure: String?,
    val countsAsAttempt: Boolean,
)

/** Delivery records: one per (command, account, channel); the in-app ones are the account's inbox. */
interface DeliveryRepository {
    /** False when the same command already made this delivery (a redelivered command). */
    fun insertIfAbsent(delivery: DeliveryEntity): Boolean

    /**
     * Marks up to [limit] due deliveries `sending` and returns them; a `sending` row older than [staleBefore] (a
     * crash while sending) is taken again. Rows taken by another replica are skipped.
     */
    fun claimDue(
        now: Instant,
        staleBefore: Instant,
        limit: Int,
    ): List<DeliveryEntity>

    fun update(
        id: UUID,
        update: DeliveryUpdate,
        now: Instant,
    )

    /** The newest in-app deliveries of [accountId] that were sent. */
    fun inbox(
        accountId: UUID,
        limit: Int,
    ): List<DeliveryEntity>

    fun markRead(
        id: UUID,
        accountId: UUID,
        now: Instant,
    ): Boolean
}

class JdbcDeliveryRepository(
    private val jdbc: JdbcClient,
) : DeliveryRepository {
    override fun insertIfAbsent(delivery: DeliveryEntity): Boolean =
        jdbc
            .sql(
                """
                insert into notification_delivery
                    (id, event_id, firm_id, account_id, event_key, channel, status, attempts, refs, due_at, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, ?, 0, cast(? as jsonb), ?, ?, ?)
                on conflict (event_id, account_id, channel) do nothing
                """.trimIndent(),
            ).params(
                delivery.id,
                delivery.eventId,
                delivery.firmId,
                delivery.accountId,
                delivery.eventKey,
                delivery.channel,
                delivery.status,
                delivery.refs,
                Timestamp.from(delivery.dueAt),
                Timestamp.from(delivery.createdAt),
                Timestamp.from(delivery.createdAt),
            ).update() == 1

    override fun claimDue(
        now: Instant,
        staleBefore: Instant,
        limit: Int,
    ): List<DeliveryEntity> =
        jdbc
            .sql(
                """
                update notification_delivery set status = 'sending', updated_at = ?
                where id in (
                    select id from notification_delivery
                    where (status in ('scheduled', 'retrying') and due_at <= ?) or (status = 'sending' and updated_at < ?)
                    order by due_at
                    limit ?
                    for update skip locked
                )
                returning *
                """.trimIndent(),
            ).params(Timestamp.from(now), Timestamp.from(now), Timestamp.from(staleBefore), limit)
            .query(::map)
            .list()

    override fun update(
        id: UUID,
        update: DeliveryUpdate,
        now: Instant,
    ) {
        jdbc
            .sql(
                """
                update notification_delivery
                set status = ?, due_at = coalesce(?, due_at), provider_id = coalesce(?, provider_id), failure = ?,
                    attempts = attempts + ?, updated_at = ?
                where id = ?
                """.trimIndent(),
            ).params(
                update.status,
                update.dueAt?.let(Timestamp::from),
                update.providerId,
                update.failure,
                if (update.countsAsAttempt) 1 else 0,
                Timestamp.from(now),
                id,
            ).update()
    }

    override fun inbox(
        accountId: UUID,
        limit: Int,
    ): List<DeliveryEntity> =
        jdbc
            .sql(
                """
                select * from notification_delivery
                where account_id = ? and channel = 'in_app' and status = 'sent'
                order by created_at desc, id
                limit ?
                """.trimIndent(),
            ).params(accountId, limit)
            .query(::map)
            .list()

    override fun markRead(
        id: UUID,
        accountId: UUID,
        now: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update notification_delivery set read_at = coalesce(read_at, ?)
                where id = ? and account_id = ? and channel = 'in_app' and status = 'sent'
                """.trimIndent(),
            ).params(Timestamp.from(now), id, accountId)
            .update() == 1

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = DeliveryEntity(
        id = rs.getObject("id", UUID::class.java),
        eventId = rs.getObject("event_id", UUID::class.java),
        firmId = rs.getObject("firm_id", UUID::class.java),
        accountId = rs.getObject("account_id", UUID::class.java),
        eventKey = rs.getString("event_key"),
        channel = rs.getString("channel"),
        status = rs.getString("status"),
        attempts = rs.getInt("attempts"),
        refs = rs.getString("refs"),
        dueAt = rs.getTimestamp("due_at").toInstant(),
        readAt = rs.getTimestamp("read_at")?.toInstant(),
        createdAt = rs.getTimestamp("created_at").toInstant(),
    )
}
