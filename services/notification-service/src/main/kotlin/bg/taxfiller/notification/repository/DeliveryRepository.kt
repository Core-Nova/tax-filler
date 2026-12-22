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

    /** The newest in-app deliveries of [accountId] that were sent: every notice the grid allowed, whatever was muted. */
    fun inbox(
        accountId: UUID,
        limit: Int,
    ): List<DeliveryEntity>

    /** E-mails of [accountId] waiting for the digest that were made before [before], oldest first. */
    fun held(
        accountId: UUID,
        before: Instant,
        limit: Int,
    ): List<DeliveryEntity>

    /** Ends the held [ids] (only those still held) with [status] and a code or provider id; returns how many. */
    fun finishHeld(
        ids: List<UUID>,
        update: DeliveryUpdate,
        now: Instant,
    ): Int

    /** Sends held e-mails on their own again (the digest was switched off): [accountId], or everyone's when null. */
    fun releaseHeld(
        accountId: UUID?,
        now: Instant,
    ): Int

    fun markRead(
        id: UUID,
        accountId: UUID,
        now: Instant,
    ): Boolean

    /** The newest delivery of [accountId] per channel, in-app excluded: its status, failure code and time (AF22). */
    fun lastPerChannel(accountId: UUID): List<LastDelivery>

    /**
     * Every delivery row of the [limit] newest commands of [accountId] that were first made before [before] (all when null),
     * newest command first, a command's rows together. A command's time is its earliest row's (AF61, the portal's "sent" list).
     */
    fun sentGroups(
        accountId: UUID,
        before: Instant?,
        limit: Int,
    ): List<SentDelivery>
}

/** One delivery row as the "sent" list reads it: key, ids (refs, as stored), channel, outcome and times; no text, no address. */
data class SentDelivery(
    val id: UUID,
    val eventId: UUID,
    val eventKey: String,
    val channel: String,
    val status: String,
    val refs: String,
    val readAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
)

/** The newest delivery of an account on one channel, as stored: codes and a time. */
data class LastDelivery(
    val channel: String,
    val status: String,
    val failure: String?,
    val at: Instant,
)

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

    override fun held(
        accountId: UUID,
        before: Instant,
        limit: Int,
    ): List<DeliveryEntity> =
        jdbc
            .sql(
                """
                select * from notification_delivery
                where account_id = ? and status = 'held' and created_at < ?
                order by created_at, id
                limit ?
                """.trimIndent(),
            ).params(accountId, Timestamp.from(before), limit)
            .query(::map)
            .list()

    override fun finishHeld(
        ids: List<UUID>,
        update: DeliveryUpdate,
        now: Instant,
    ): Int {
        if (ids.isEmpty()) return 0
        return jdbc
            .sql(
                """
                update notification_delivery
                set status = :status, provider_id = :provider, failure = :failure, attempts = attempts + :attempt, updated_at = :now
                where id in (:ids) and status = 'held'
                """.trimIndent(),
            ).param("status", update.status)
            .param("provider", update.providerId)
            .param("failure", update.failure)
            .param("attempt", if (update.countsAsAttempt) 1 else 0)
            .param("now", Timestamp.from(now))
            .param("ids", ids)
            .update()
    }

    override fun releaseHeld(
        accountId: UUID?,
        now: Instant,
    ): Int {
        val owner = if (accountId == null) "" else "and account_id = :account"
        val statement =
            jdbc
                .sql(
                    "update notification_delivery set status = 'scheduled', due_at = :now, updated_at = :now where status = 'held' $owner",
                ).param("now", Timestamp.from(now))
        return (if (accountId == null) statement else statement.param("account", accountId)).update()
    }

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

    override fun lastPerChannel(accountId: UUID): List<LastDelivery> =
        jdbc
            .sql(
                """
                select distinct on (channel) channel, status, failure, updated_at
                from notification_delivery
                where account_id = ? and channel <> 'in_app' and status in ('sent', 'failed', 'dead', 'retrying')
                order by channel, updated_at desc
                """.trimIndent(),
            ).params(accountId)
            .query { rs, _ -> LastDelivery(rs.getString(1), rs.getString(2), rs.getString(3), rs.getTimestamp(4).toInstant()) }
            .list()

    override fun sentGroups(
        accountId: UUID,
        before: Instant?,
        limit: Int,
    ): List<SentDelivery> =
        jdbc
            .sql(
                """
                select d.id, d.event_id, d.event_key, d.channel, d.status, d.refs::text as refs, d.read_at, d.created_at, d.updated_at
                from notification_delivery d
                join (
                    select event_id, min(created_at) as first_at
                    from notification_delivery
                    where account_id = :account
                    group by event_id
                    having min(created_at) < coalesce(cast(:before as timestamptz), 'infinity'::timestamptz)
                    order by min(created_at) desc, event_id
                    limit :limit
                ) g on g.event_id = d.event_id
                where d.account_id = :account
                order by g.first_at desc, d.event_id, d.channel
                """.trimIndent(),
            ).param("account", accountId)
            .param("before", before?.let(Timestamp::from), java.sql.Types.TIMESTAMP)
            .param("limit", limit)
            .query { rs, _ ->
                SentDelivery(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("event_id", UUID::class.java),
                    rs.getString("event_key"),
                    rs.getString("channel"),
                    rs.getString("status"),
                    rs.getString("refs"),
                    rs.getTimestamp("read_at")?.toInstant(),
                    rs.getTimestamp("created_at").toInstant(),
                    rs.getTimestamp("updated_at").toInstant(),
                )
            }.list()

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
