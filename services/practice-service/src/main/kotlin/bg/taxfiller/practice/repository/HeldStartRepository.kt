package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** A signed proposal whose work waits for the client group's AML clearance (V47). */
data class HeldStart(
    val proposalId: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val signedAt: Instant,
)

/** `held_start`; in a transaction bound to the firm unless said. */
interface HeldStarts {
    fun add(start: HeldStart)

    /** The firms with waiting work; no firm is bound, a policy opens exactly this. */
    fun firmsWaiting(): List<UUID>

    /** The proposals that wait, the oldest first; of [clientId] only when given. */
    fun waiting(
        firmId: UUID,
        clientId: UUID?,
    ): List<UUID>

    /** The waiting start, locked for the rest of the transaction; null when it was released. */
    fun forUpdate(proposalId: UUID): HeldStart?

    fun release(
        proposalId: UUID,
        at: Instant,
    )
}

class JdbcHeldStarts(
    private val jdbc: JdbcClient,
) : HeldStarts {
    override fun add(start: HeldStart) {
        jdbc
            .sql("insert into held_start (proposal_id, firm_id, client_id, signed_at) values (?, ?, ?, ?)")
            .params(start.proposalId, start.firmId, start.clientId, Timestamp.from(start.signedAt))
            .update()
    }

    override fun firmsWaiting(): List<UUID> {
        jdbc
            .sql("select set_config('app.consumer_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select distinct firm_id from held_start where released_at is null")
            .query(UUID::class.java)
            .list()
    }

    override fun waiting(
        firmId: UUID,
        clientId: UUID?,
    ): List<UUID> =
        jdbc
            .sql(
                "select proposal_id from held_start where firm_id = ? and released_at is null " +
                    "and client_id = coalesce(?::uuid, client_id) order by signed_at, proposal_id",
            ).params(firmId, clientId)
            .query(UUID::class.java)
            .list()

    override fun forUpdate(proposalId: UUID): HeldStart? =
        jdbc
            .sql(
                "select proposal_id, firm_id, client_id, signed_at from held_start where proposal_id = ? and released_at is null for update",
            ).param(proposalId)
            .query { rs, _ ->
                HeldStart(
                    rs.getObject("proposal_id", UUID::class.java),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getTimestamp("signed_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun release(
        proposalId: UUID,
        at: Instant,
    ) {
        jdbc.sql("update held_start set released_at = ? where proposal_id = ?").params(Timestamp.from(at), proposalId).update()
    }
}
