package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `client_aml_gate`: which client groups have an approved AML file, and which wait for one to become clients. */
interface AmlClearances {
    /** Whether compliance-service approved an AML file of [clientId]. */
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

    /** Records the approval of [amlFileId]; true when the group was waiting for it (the wait ends here). */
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
            .sql("select count(*) from client_aml_gate where firm_id = ? and client_id = ? and approved_at is not null")
            .params(firmId, clientId)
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
        val waiting =
            jdbc
                .sql("select waiting_since is not null from client_aml_gate where firm_id = ? and client_id = ? for update")
                .params(firmId, clientId)
                .query(Boolean::class.java)
                .optional()
                .orElse(false)
        jdbc
            .sql(
                "insert into client_aml_gate (firm_id, client_id, aml_file_id, approved_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, client_id) do update set aml_file_id = excluded.aml_file_id, " +
                    "approved_at = excluded.approved_at, waiting_since = null",
            ).params(firmId, clientId, amlFileId, Timestamp.from(at))
            .update()
        return waiting
    }
}
