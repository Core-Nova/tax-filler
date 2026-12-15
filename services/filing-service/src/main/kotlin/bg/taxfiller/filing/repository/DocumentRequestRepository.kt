package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.model.DismissReason
import bg.taxfiller.filing.model.DocumentRequest
import bg.taxfiller.filing.model.DocumentRequestItem
import bg.taxfiller.filing.model.DocumentRequestStatus
import bg.taxfiller.filing.model.NewRequestItem
import bg.taxfiller.filing.model.RequestItemStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * Reads and writes `document_request` and its items (N12). The item note is sealed with [FieldCipher] (bound to the case
 * id and the column `note_enc`) before it is stored and opened when it is read; nothing else here is personal.
 */
@Repository
class DocumentRequestRepository(
    private val jdbc: JdbcClient,
    private val cipher: FieldCipher,
) {
    fun create(
        caseId: UUID,
        requestedBy: UUID,
        items: List<NewRequestItem>,
        at: Instant,
    ): UUID {
        val id = UUID.randomUUID()
        val stamp = Timestamp.from(at)
        jdbc
            .sql("insert into document_request (id, case_id, requested_by, status, created_at, updated_at) values (?, ?, ?, 'open', ?, ?)")
            .params(id, caseId, requestedBy, stamp, stamp)
            .update()
        items.forEachIndexed { position, item ->
            val sealed = item.note?.let { cipher.encrypt(it, caseId, NOTE) }
            jdbc
                .sql(
                    """
                    insert into document_request_item (id, request_id, position, doc_type, note_enc, note_kid, status, updated_at)
                    values (?, ?, ?, ?, ?, ?, 'requested', ?)
                    """.trimIndent(),
                ).params(UUID.randomUUID(), id, position, item.docType, sealed?.payload, sealed?.keyId, stamp)
                .update()
        }
        return id
    }

    /** Every request of the case, newest first, each with its items in the order they were asked. */
    fun forCase(caseId: UUID): List<DocumentRequest> {
        val requests =
            jdbc
                .sql("select * from document_request where case_id = ? order by created_at desc, id")
                .param(caseId)
                .query { rs, _ -> requestOf(rs) }
                .list()
        if (requests.isEmpty()) return emptyList()
        val items = itemsOf(caseId)
        return requests.map { it.copy(items = items[it.id].orEmpty()) }
    }

    fun find(
        caseId: UUID,
        requestId: UUID,
    ): DocumentRequest? = forCase(caseId).firstOrNull { it.id == requestId }

    /** Locks the request row until the transaction ends; null when the case has no such request. */
    fun lock(
        caseId: UUID,
        requestId: UUID,
    ): Boolean =
        jdbc
            .sql("select id from document_request where id = ? and case_id = ? for update")
            .params(requestId, caseId)
            .query(UUID::class.java)
            .optional()
            .isPresent

    fun setStatus(
        requestId: UUID,
        status: DocumentRequestStatus,
        at: Instant,
    ) {
        jdbc
            .sql("update document_request set status = ?, updated_at = ? where id = ?")
            .params(status.wire, Timestamp.from(at), requestId)
            .update()
    }

    /** Marks a still requested item dismissed with [reason]; false when it was no longer requested. */
    fun dismiss(
        requestId: UUID,
        itemId: UUID,
        reason: DismissReason,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update document_request_item set status = 'dismissed', dismiss_reason = ?, updated_at = ?
                 where id = ? and request_id = ? and status = 'requested'
                """.trimIndent(),
            ).params(reason.wire, Timestamp.from(at), itemId, requestId)
            .update() == 1

    /**
     * Marks the first still requested item of kind [docType] in an open request of the case received by [documentId] and
     * returns its request id; null when none waits or the document already answered an item (so a scan and its later
     * confirmation count once).
     */
    fun receive(
        caseId: UUID,
        docType: String,
        documentId: UUID,
        at: Instant,
    ): UUID? {
        val already =
            jdbc
                .sql(
                    """
                    select count(*) from document_request_item i join document_request r on r.id = i.request_id
                     where r.case_id = ? and i.received_document_id = ?
                    """.trimIndent(),
                ).params(caseId, documentId)
                .query(Int::class.java)
                .single()
        if (already > 0) return null
        return jdbc
            .sql(
                """
                update document_request_item set status = 'received', received_document_id = ?, updated_at = ?
                 where id = (
                    select i.id from document_request_item i join document_request r on r.id = i.request_id
                     where r.case_id = ? and r.status = 'open' and i.status = 'requested' and i.doc_type = ?
                     order by r.created_at, i.position
                     limit 1
                     for update of i
                 )
                returning request_id
                """.trimIndent(),
            ).params(documentId, Timestamp.from(at), caseId, docType)
            .query(UUID::class.java)
            .optional()
            .orElse(null)
    }

    /** True while an item of the request is still requested. */
    fun hasOpenItems(requestId: UUID): Boolean =
        jdbc
            .sql("select count(*) from document_request_item where request_id = ? and status = 'requested'")
            .param(requestId)
            .query(Int::class.java)
            .single() > 0

    private fun itemsOf(caseId: UUID): Map<UUID, List<DocumentRequestItem>> =
        jdbc
            .sql(
                """
                select i.* from document_request_item i join document_request r on r.id = i.request_id
                 where r.case_id = ? order by i.request_id, i.position
                """.trimIndent(),
            ).param(caseId)
            .query { rs, _ -> rs.getObject("request_id", UUID::class.java) to itemOf(rs, caseId) }
            .list()
            .groupBy({ it.first }, { it.second })

    private fun requestOf(rs: ResultSet) =
        DocumentRequest(
            id = rs.getObject("id", UUID::class.java),
            caseId = rs.getObject("case_id", UUID::class.java),
            requestedBy = rs.getObject("requested_by", UUID::class.java),
            status = DocumentRequestStatus.fromWire(rs.getString("status")),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
            items = emptyList(),
        )

    private fun itemOf(
        rs: ResultSet,
        caseId: UUID,
    ) = DocumentRequestItem(
        id = rs.getObject("id", UUID::class.java),
        docType = rs.getString("doc_type"),
        note = rs.getString("note_enc")?.let { cipher.decrypt(EncryptedValue(rs.getString("note_kid"), it), caseId, NOTE) },
        status = RequestItemStatus.fromWire(rs.getString("status")),
        dismissReason = DismissReason.fromWire(rs.getString("dismiss_reason")),
        receivedDocumentId = rs.getObject("received_document_id", UUID::class.java),
        updatedAt = rs.getTimestamp("updated_at").toInstant(),
    )

    private companion object {
        /** Part of the associated data of the sealed note: renaming the column makes stored notes unreadable. */
        const val NOTE = "note_enc"
    }
}
