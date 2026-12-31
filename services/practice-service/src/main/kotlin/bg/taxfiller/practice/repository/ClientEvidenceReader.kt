package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.util.UUID

/** What the deletion of a client group asks first (V48). [formerSince] is null while the firm still works for it. */
data class ClientEvidence(
    val status: String,
    val formerSince: Instant?,
    /** Something was signed or approved: a proposal, a power of attorney, a consumer contract. */
    val signed: Boolean,
)

/** Reads in the firm's transaction. */
interface ClientEvidenceReader {
    /** Null when the firm has no such client group. */
    fun of(
        firmId: UUID,
        clientId: UUID,
    ): ClientEvidence?

    /** Whether a consumer who withdrew still waits for the settlement; [clientId] null means any of the firm's. */
    fun hasOpenWithdrawal(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean
}

class JdbcClientEvidenceReader(
    private val jdbc: JdbcClient,
) : ClientEvidenceReader {
    override fun of(
        firmId: UUID,
        clientId: UUID,
    ): ClientEvidence? =
        jdbc
            .sql(EVIDENCE)
            .param("firm", firmId)
            .param("client", clientId)
            .query { rs, _ -> ClientEvidence(rs.getString("status"), rs.getTimestamp("since")?.toInstant(), rs.getBoolean("signed")) }
            .optional()
            .orElse(null)

    override fun hasOpenWithdrawal(
        firmId: UUID,
        clientId: UUID?,
    ): Boolean {
        val ofClient = if (clientId == null) "" else " and client_id = ?"
        return jdbc
            .sql(
                "select exists (select 1 from consumer_contract where firm_id = ?$ofClient " +
                    "and withdrawn_at is not null and settled_at is null)",
            ).params(listOfNotNull(firmId, clientId))
            .query(Boolean::class.java)
            .single()
    }

    private companion object {
        /** The last move to `former` from the history; without a line of it (an import), the last change of the record. */
        val EVIDENCE =
            """
            select g.status,
                   case when g.status = 'former' then coalesce(
                       (select max(a.at) from record_activity a
                         where a.firm_id = g.firm_id and a.record_id = g.id and a.to_status = 'former'), g.updated_at) end as since,
                   exists (select 1 from proposal p where p.firm_id = g.firm_id and p.client_id = g.id and p.status = 'signed')
                       or exists (select 1 from consumer_contract c where c.firm_id = g.firm_id and c.client_id = g.id)
                       or exists (select 1 from poa a where a.firm_id = g.firm_id and a.client_id = g.id
                                                       and a.status not in ('draft', 'signing')) as signed
              from client_group g
             where g.firm_id = :firm and g.id = :client
            """.trimIndent()
    }
}
