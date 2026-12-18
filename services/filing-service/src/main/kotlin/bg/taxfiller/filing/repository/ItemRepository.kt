package bg.taxfiller.filing.repository

import bg.taxfiller.filing.event.CaseHistoryRecorder
import bg.taxfiller.filing.event.DocumentArrivals
import bg.taxfiller.filing.model.DocumentValues
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.StoredDocument
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/** The `item` table: the confirmed or typed values of each document of a case. */
@Repository
class ItemRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
    private val history: CaseHistoryRecorder,
    private val arrivals: DocumentArrivals,
) {
    /**
     * Replaces everything stored for the document with its values; its source is the document id or `typed`. Writes one
     * `document_confirmed` history entry (PV18) with the values before and after, at the case's current version: call it
     * in the transaction of the version bump. A requested document of this kind is marked received (N12).
     */
    @Transactional
    fun replaceForDocument(
        caseId: UUID,
        document: DocumentValues,
        confirmedBy: UUID,
    ) {
        val (documentId, docType, source, values) = document
        val before = valuesOf(caseId, documentId)
        jdbc.sql("delete from item where case_id = ? and document_id = ?").params(caseId, documentId).update()
        values.forEach { (key, value) ->
            jdbc
                .sql(
                    """
                    insert into item (id, case_id, document_id, doc_type, field_key, value, source, confirmed_by)
                    values (?, ?, ?, ?, ?, ?::jsonb, ?, ?)
                    """.trimIndent(),
                ).params(UUID.randomUUID(), caseId, documentId, docType, key, json.writeValueAsString(value), source, confirmedBy)
                .update()
        }
        val version =
            jdbc
                .sql("select version from tax_case where id = ?")
                .param(caseId)
                .query(Int::class.java)
                .single()
        val change = HistoryChange(caseId, HistoryKind.DOCUMENT_CONFIRMED, "$docType:$documentId", confirmedBy, version, before, values)
        history.record(change)
        arrivals.added(caseId, documentId, docType)
    }

    /** What is stored for the document as field key to value, or null when nothing is. */
    fun valuesOf(
        caseId: UUID,
        documentId: UUID,
    ): Map<String, Any?>? =
        forCase(caseId)
            .filter { it.documentId == documentId }
            .associate { it.key to it.value }
            .takeIf { it.isNotEmpty() }

    /** Removes everything stored for a document of this case; true when there was something. */
    fun deleteForDocument(
        caseId: UUID,
        documentId: UUID,
    ): Boolean = jdbc.sql("delete from item where case_id = ? and document_id = ?").params(caseId, documentId).update() > 0

    /** One row per document that has stored values: its type, source and when the values were stored. */
    fun documentsForCase(caseId: UUID): List<StoredDocument> =
        jdbc
            .sql(
                """
                select document_id, min(doc_type) as doc_type, min(source) as source, max(confirmed_at) as at
                  from item where case_id = ? group by document_id order by max(confirmed_at), document_id
                """.trimIndent(),
            ).param(caseId)
            .query { rs, _ ->
                StoredDocument(
                    rs.getObject("document_id", UUID::class.java),
                    rs.getString("doc_type"),
                    rs.getString("source"),
                    rs.getTimestamp("at").toInstant(),
                )
            }.list()

    fun forCase(caseId: UUID): List<Item> =
        jdbc
            .sql(
                "select document_id, doc_type, field_key, value::text as value, source from item where case_id = ? order by confirmed_at, field_key",
            ).param(caseId)
            .query { rs, _ ->
                Item(
                    rs.getObject("document_id", UUID::class.java),
                    rs.getString("doc_type"),
                    rs.getString("field_key"),
                    json.readValue(rs.getString("value"), Any::class.java),
                    rs.getString("source"),
                )
            }.list()
}
