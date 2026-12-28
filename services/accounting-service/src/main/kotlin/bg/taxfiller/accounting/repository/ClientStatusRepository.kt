package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.entity.ClientStatusRow
import bg.taxfiller.records.ProjectionClock
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The projection of practice-service's client statuses (`client_status`); both calls run in the firm's transaction. */
interface ClientStatusStore {
    fun find(
        firmId: UUID,
        clientId: UUID,
    ): ClientStatusRow?

    /**
     * Stores [status] reported at [at]; returns false (and changes nothing) when the client already has that status or
     * the stored one is newer, so a replayed or out-of-order event is harmless and `since` keeps the first moment.
     */
    fun record(
        firmId: UUID,
        clientId: UUID,
        status: String,
        at: Instant,
    ): Boolean
}

class JdbcClientStatusRepository(
    private val jdbc: JdbcClient,
) : ClientStatusStore {
    private val clock = ProjectionClock(jdbc)

    override fun find(
        firmId: UUID,
        clientId: UUID,
    ): ClientStatusRow? =
        jdbc
            .sql("select status, since from client_status where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query { rs, _ -> ClientStatusRow(rs.getString("status"), rs.getTimestamp("since").toInstant()) }
            .optional()
            .orElse(null)

    override fun record(
        firmId: UUID,
        clientId: UUID,
        status: String,
        at: Instant,
    ): Boolean =
        // the clock moves with every event, also one that repeats the status: `since` alone would let an older one win
        clock.advance(firmId, "client_status", clientId.toString(), at) && write(firmId, clientId, status, at)

    private fun write(
        firmId: UUID,
        clientId: UUID,
        status: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into client_status (firm_id, client_id, status, since) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set status = excluded.status, since = excluded.since " +
                    "where client_status.status <> excluded.status and client_status.since <= excluded.since",
            ).params(firmId, clientId, status, Timestamp.from(at))
            .update() > 0
}
