package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.Proposal
import bg.taxfiller.filing.model.ScannedDocument
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/** The `proposal` table: what the scanner read from each document of a case, until the user confirms or replaces it. */
@Repository
class ProposalRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    /** Stores a scan result as pending; a proposal the user already confirmed is never replaced. */
    fun savePending(
        scan: ScannedDocument,
        warnings: JsonNode = json.createArrayNode(),
    ) {
        jdbc
            .sql(
                """
                insert into proposal (document_id, case_id, doc_type, fields, template_set_version, warnings, status)
                values (?, ?, ?, ?::jsonb, ?, ?::jsonb, 'pending')
                on conflict (document_id) do update
                   set doc_type = excluded.doc_type, fields = excluded.fields, template_set_version = excluded.template_set_version,
                       warnings = excluded.warnings, status = 'pending', reason = null, received_at = now()
                 where proposal.status <> 'confirmed' and proposal.case_id = excluded.case_id
                """.trimIndent(),
            ).params(
                scan.documentId,
                scan.caseId,
                scan.docType,
                json.writeValueAsString(scan.fields),
                scan.templateSetVersion,
                json.writeValueAsString(warnings),
            ).update()
    }

    fun saveFailed(
        documentId: UUID,
        caseId: UUID,
        reason: String,
    ) {
        jdbc
            .sql(
                """
                insert into proposal (document_id, case_id, fields, reason, status) values (?, ?, '[]'::jsonb, ?, 'failed')
                on conflict (document_id) do update set status = 'failed', reason = excluded.reason, received_at = now()
                 where proposal.status <> 'confirmed' and proposal.case_id = excluded.case_id
                """.trimIndent(),
            ).params(documentId, caseId, reason)
            .update()
    }

    fun find(
        caseId: UUID,
        documentId: UUID,
    ): Proposal? =
        jdbc
            .sql(
                "select document_id, case_id, doc_type, fields::text as fields, reason, received_at, status, warnings::text as warnings, placed_type from proposal where case_id = ? and document_id = ?",
            ).params(caseId, documentId)
            .query { rs, _ -> proposalOf(rs) }
            .optional()
            .orElse(null)

    fun forCase(caseId: UUID): List<Proposal> =
        jdbc
            .sql(
                "select document_id, case_id, doc_type, fields::text as fields, reason, received_at, status, warnings::text as warnings, placed_type from proposal where case_id = ? order by received_at, document_id",
            ).param(caseId)
            .query { rs, _ -> proposalOf(rs) }
            .list()

    fun setStatus(
        documentId: UUID,
        status: String,
    ) {
        jdbc.sql("update proposal set status = ? where document_id = ?").params(status, documentId).update()
    }

    /** The person's choice of type for a document (TX21); a later scan of the same document keeps it. */
    fun place(
        caseId: UUID,
        documentId: UUID,
        docType: String,
    ) {
        jdbc.sql("update proposal set placed_type = ? where case_id = ? and document_id = ?").params(docType, caseId, documentId).update()
    }

    /** Removes the proposal of a document of this case; true when there was one. */
    fun delete(
        caseId: UUID,
        documentId: UUID,
    ): Boolean = jdbc.sql("delete from proposal where case_id = ? and document_id = ?").params(caseId, documentId).update() > 0

    private fun proposalOf(rs: ResultSet) =
        Proposal(
            documentId = rs.getObject("document_id", UUID::class.java),
            caseId = rs.getObject("case_id", UUID::class.java),
            docType = rs.getString("doc_type"),
            fields = json.readTree(rs.getString("fields")),
            reason = rs.getString("reason"),
            receivedAt = rs.getTimestamp("received_at").toInstant(),
            status = rs.getString("status"),
            warnings = json.readTree(rs.getString("warnings")),
            placedType = rs.getString("placed_type"),
        )
}
