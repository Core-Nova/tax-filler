package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `client_aml_gate`: which client groups have an approved AML file, and which wait for one to become clients. */
interface AmlClearances {
    /** Whether compliance-service's latest word on [clientId] is an approved AML file. */
    fun approved(
        firmId: UUID,
        clientId: UUID,
    ): Boolean

    /** [clientId] would have become a client at [at] but waits for its approved AML file. */
    fun markWaiting(
        firmId: UUID,
        clientId: UUID,
        at: Instant,
    )

    /** Records that the group has had no approved AML file since [at]; an older word changes nothing. */
    fun recordEnd(
        firmId: UUID,
        clientId: UUID,
        at: Instant,
    )

    /** Records the approval of [amlFileId] at [at]; true when the group waited for it and is cleared now (the wait ends here). */
    fun recordApproval(
        firmId: UUID,
        clientId: UUID,
        amlFileId: UUID,
        at: Instant,
    ): Boolean
}

class JdbcAmlClearances(
    private val jdbc: JdbcClient,
) : AmlClearances {
    override fun approved(
        firmId: UUID,
        clientId: UUID,
    ): Boolean =
        jdbc
            .sql(
                "select count(*) from client_aml_gate where firm_id = ? and client_id = ? and approved_at is not null " +
                    "and (ended_at is null or ended_at < approved_at)",
            ).params(firmId, clientId)
            .query(Int::class.java)
            .single() > 0

    override fun markWaiting(
        firmId: UUID,
        clientId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into client_aml_gate (firm_id, client_id, waiting_since) values (?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set waiting_since = coalesce(client_aml_gate.waiting_since, excluded.waiting_since)",
            ).params(firmId, clientId, Timestamp.from(at))
            .update()
    }

    override fun recordApproval(
        firmId: UUID,
        clientId: UUID,
        amlFileId: UUID,
        at: Instant,
    ): Boolean {
        jdbc
            .sql(
                "insert into client_aml_gate (firm_id, client_id, aml_file_id, approved_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set aml_file_id = excluded.aml_file_id, " +
                    "approved_at = excluded.approved_at " +
                    "where client_aml_gate.approved_at is null or client_aml_gate.approved_at <= excluded.approved_at",
            ).params(firmId, clientId, amlFileId, Timestamp.from(at))
            .update()
        if (!approved(firmId, clientId)) return false
        return jdbc
            .sql("update client_aml_gate set waiting_since = null where firm_id = ? and client_id = ? and waiting_since is not null")
            .params(firmId, clientId)
            .update() > 0
    }

    override fun recordEnd(
        firmId: UUID,
        clientId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into client_aml_gate (firm_id, client_id, ended_at) values (?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set ended_at = greatest(client_aml_gate.ended_at, excluded.ended_at)",
            ).params(firmId, clientId, Timestamp.from(at))
            .update()
    }
}
