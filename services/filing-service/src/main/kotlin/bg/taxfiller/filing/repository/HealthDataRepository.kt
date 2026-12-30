package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.model.HistoryKind
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * The deletes of a withdrawn `health_data` consent (V13) on one case: the health answers with their history entries, the
 * stored computations (their relief lines may reveal a disability), the documents of a marked type and the rewrite of
 * sealed details history values.
 * Mandatory transaction: the caller bumps the case version in the same one.
 */
@Repository
class HealthDataRepository(
    private val jdbc: JdbcClient,
    private val history: CaseHistoryRepository,
) {
    /** Deletes the answers to [keys] (obsolete ones too); returns how many there were. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteAnswers(
        caseId: UUID,
        keys: Set<String>,
    ): Int =
        keys.sumOf { key ->
            jdbc.sql("delete from answer where case_id = ? and question_key = ?").params(caseId, key).update()
        }

    /** Deletes the history entries that carry values of the answers to [keys]: set, cleared and obsoleted. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteAnswerHistory(
        caseId: UUID,
        keys: Set<String>,
    ): Int =
        keys.sumOf { key ->
            jdbc
                .sql("delete from case_history where case_id = ? and subject = ? and kind in (?, ?, ?)")
                .params(caseId, key, ANSWER_SET, ANSWER_CLEARED, ANSWER_OBSOLETED)
                .update()
        }

    /** The `details_changed` entries of the case, values still sealed. */
    fun detailsHistory(caseId: UUID): List<CaseHistoryRow> = history.forCase(caseId).filter { it.kind == HistoryKind.DETAILS_CHANGED.wire }

    /** Replaces the sealed values of one history entry (a redaction: the entry keeps its place, actor and time). */
    @Transactional(propagation = Propagation.MANDATORY)
    fun replaceHistoryValues(
        entryId: UUID,
        old: EncryptedValue?,
        new: EncryptedValue?,
    ) {
        jdbc
            .sql("update case_history set old_enc = ?, old_kid = ?, new_enc = ?, new_kid = ? where id = ?")
            .params(old?.payload, old?.keyId, new?.payload, new?.keyId, entryId)
            .update()
    }

    /** Deletes the stored computations of the case's versions below [version]; the next read computes without the health data. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteComputationsBefore(
        caseId: UUID,
        version: Int,
    ): Int = jdbc.sql("delete from computation where case_id = ? and case_version < ?").params(caseId, version).update()

    /**
     * The documents of the case kept under one of [types]: the type the person put the document under counts before the
     * one the scanner read. Values typed without a file count.
     */
    fun documentsOfTypes(
        caseId: UUID,
        types: Set<String>,
    ): Set<UUID> =
        types
            .flatMap { type ->
                jdbc
                    .sql(
                        """
                        select document_id from proposal where case_id = ? and coalesce(placed_type, doc_type) = ?
                        union select document_id from item where case_id = ? and doc_type = ?
                        """.trimIndent(),
                    ).params(caseId, type, caseId, type)
                    .query(UUID::class.java)
                    .list()
            }.toSet()

    /** The documents that were confirmed under one of [types] at some time: removed since, or kept under another type now. */
    fun documentsOnceOfTypes(
        caseId: UUID,
        types: Set<String>,
    ): Set<UUID> =
        types
            .flatMap { type ->
                jdbc
                    .sql(
                        """
                        select distinct split_part(subject, ':', 2)::uuid from case_history
                         where case_id = ? and kind = ? and split_part(subject, ':', 1) = ?
                        """.trimIndent(),
                    ).params(caseId, DOCUMENT_CONFIRMED, type)
                    .query(UUID::class.java)
                    .list()
            }.toSet()

    /** Deletes the values and the proposal of one document; true when the case had any. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteDocument(
        caseId: UUID,
        documentId: UUID,
    ): Boolean {
        val items = jdbc.sql("delete from item where case_id = ? and document_id = ?").params(caseId, documentId).update()
        val proposals = jdbc.sql("delete from proposal where case_id = ? and document_id = ?").params(caseId, documentId).update()
        return items + proposals > 0
    }

    /** Deletes the history entries that carry values of one document: confirmed and removed; returns how many. */
    @Transactional(propagation = Propagation.MANDATORY)
    fun deleteDocumentHistory(
        caseId: UUID,
        documentId: UUID,
    ): Int =
        jdbc
            .sql(
                """
                delete from case_history where case_id = ?
                   and ((kind = ? and split_part(subject, ':', 2) = ?) or (kind = ? and subject = ?))
                """.trimIndent(),
            ).params(caseId, DOCUMENT_CONFIRMED, documentId.toString(), DOCUMENT_REMOVED, documentId.toString())
            .update()

    private companion object {
        val ANSWER_SET = HistoryKind.ANSWER_SET.wire
        val ANSWER_CLEARED = HistoryKind.ANSWER_CLEARED.wire
        val ANSWER_OBSOLETED = HistoryKind.ANSWER_OBSOLETED.wire
        val DOCUMENT_CONFIRMED = HistoryKind.DOCUMENT_CONFIRMED.wire
        val DOCUMENT_REMOVED = HistoryKind.DOCUMENT_REMOVED.wire
    }
}
