package bg.taxfiller.practice.repository

import bg.taxfiller.practice.entity.SignatureEventRow
import bg.taxfiller.practice.entity.SignatureRequestRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.util.UUID

/** The signing requests sent to the e-signature provider and the provider callbacks already applied. */
interface SignatureStore {
    fun addRequest(row: SignatureRequestRow)

    /**
     * The firm of [proposalId]'s signing requests, for a provider callback that carries no firm token: reads them by
     * proposal (the `signature_request_callback` policy) in the caller's transaction. Null when none was sent.
     */
    fun firmOfRequest(proposalId: UUID): UUID?

    fun seen(
        firmId: UUID,
        eventId: String,
    ): Boolean

    fun addEvent(row: SignatureEventRow)
}

class JdbcSignatureRepository(
    private val jdbc: JdbcClient,
) : SignatureStore {
    override fun addRequest(row: SignatureRequestRow) {
        jdbc
            .sql("insert into signature_request (id, firm_id, proposal_id, provider, reference, created_at) values (?, ?, ?, ?, ?, ?)")
            .params(row.id, row.firmId, row.proposalId, row.provider, row.reference, Timestamp.from(row.createdAt))
            .update()
    }

    override fun firmOfRequest(proposalId: UUID): UUID? {
        jdbc
            .sql("select set_config('app.callback_proposal', ?, true)")
            .param(proposalId.toString())
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id from signature_request where proposal_id = ? limit 1")
            .param(proposalId)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    override fun seen(
        firmId: UUID,
        eventId: String,
    ): Boolean =
        jdbc
            .sql("select count(*) from signature_event where firm_id = ? and event_id = ?")
            .params(firmId, eventId)
            .query(Int::class.java)
            .single() > 0

    override fun addEvent(row: SignatureEventRow) {
        jdbc
            .sql(
                "insert into signature_event (firm_id, event_id, proposal_id, outcome, document_ref, received_at) values (?, ?, ?, ?, ?, ?)",
            ).params(row.firmId, row.eventId, row.proposalId, row.outcome, row.documentRef, Timestamp.from(row.receivedAt))
            .update()
    }
}
