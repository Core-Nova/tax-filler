package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.PushTicketEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Provider tickets of pushes that were accepted, until their receipt is read. */
interface PushTicketRepository {
    fun add(
        ticketId: String,
        deviceId: UUID,
        at: Instant,
    )

    /** The oldest tickets made at or before [olderThan], at most [limit]. */
    fun due(
        olderThan: Instant,
        limit: Int,
    ): List<PushTicketEntity>

    fun delete(ticketIds: Collection<String>)
}

class JdbcPushTicketRepository(
    private val jdbc: JdbcClient,
) : PushTicketRepository {
    override fun add(
        ticketId: String,
        deviceId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into push_ticket (ticket_id, device_id, created_at) select ?, ?, ? where exists (select 1 from device_token where id = ?) on conflict do nothing",
            ).params(ticketId, deviceId, Timestamp.from(at), deviceId)
            .update()
    }

    override fun due(
        olderThan: Instant,
        limit: Int,
    ): List<PushTicketEntity> =
        jdbc
            .sql("select * from push_ticket where created_at <= ? order by created_at limit ?")
            .params(Timestamp.from(olderThan), limit)
            .query { rs, _ ->
                PushTicketEntity(
                    rs.getString("ticket_id"),
                    rs.getObject("device_id", UUID::class.java),
                    rs.getTimestamp("created_at").toInstant(),
                )
            }.list()

    override fun delete(ticketIds: Collection<String>) {
        ticketIds.forEach { jdbc.sql("delete from push_ticket where ticket_id = ?").param(it).update() }
    }
}
